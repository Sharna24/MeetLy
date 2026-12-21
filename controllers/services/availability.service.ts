import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { addDays, dayOfDate, isRealDate, nowInZone } from '../../backend/src/common/dates';
import { intersect, Span, subtract } from '../../backend/src/common/slots';
import { MAX_DAYS_AHEAD, MIN_POKE_MIN, POKE_TIMEZONE } from '../../backend/src/config/poke.config';
import { Poke } from '../../models/entities/poke.entity';
import { User } from '../../models/entities/user.entity';
import { computeFreeSlots } from './free-time.service';
import { FriendsService, PersonView, toPerson } from './friends.service';
import { RoutineService } from './routine.service';
import { routineAccess } from './visibility.service';

// "Who is free?" for the Home page and the "Find a time together" page.
// Three rules are always applied:
//   - a friend in Ghost Mode is hidden (we only count them, we never show their time)
//   - a friend who does not share their routine with me is left out too (R4 Routine sharing)
//   - a friend with no routine is not shown as free (we cannot know)
@Injectable()
export class AvailabilityService {
  constructor(
    @InjectRepository(Poke) private readonly pokes: Repository<Poke>,
    @InjectRepository(User) private readonly users: Repository<User>,
    private readonly friends: FriendsService,
    private readonly routine: RoutineService,
  ) {}

  // ---------- Home: who is free right now? ----------

  async freeNow(me: string) {
    const now = nowInZone(POKE_TIMEZONE);
    const day = dayOfDate(now.date);
    const ids = await this.friends.friendIds(me);

    const result = {
      today: now.date,
      day,
      nowMin: now.minutes,
      totalFriends: 0,
      free: [] as { person: PersonView; freeUntilMin: number; minutesLeft: number }[],
      later: [] as { person: PersonView; freeFromMin: number }[],
      busyCount: 0,     // friends who are in class (or have plans) and have no free time left today
      hiddenCount: 0,   // friends in Ghost Mode
      notSharedCount: 0, // friends who keep their routine private from me (R4)
      noRoutineCount: 0, // friends who have not added a routine yet
    };
    if (ids.length === 0) return result;

    const people = (await this.users.find({ where: { id: In(ids) } })).filter((u) => u.status !== 'blocked');
    result.totalFriends = people.length;
    const plans = await this.acceptedPlans(people.map((p) => p.id), now.date);

    for (const u of people) {
      if (u.ghostMode === true) { result.hiddenCount++; continue; }
      if (routineAccess(u, me) === 'none') { result.notSharedCount++; continue; }
      const entries = await this.routine.list(u.id);
      if (entries.length === 0) { result.noRoutineCount++; continue; }

      const slots = subtract(
        computeFreeSlots(entries).filter((s) => s.day === day),
        plans.filter((p) => p.senderId === u.id || p.receiverId === u.id),
      );
      const current = slots.find((s) => s.startMin <= now.minutes && now.minutes < s.endMin);
      if (current) {
        result.free.push({ person: toPerson(u), freeUntilMin: current.endMin, minutesLeft: current.endMin - now.minutes });
        continue;
      }
      const next = slots.find((s) => s.startMin > now.minutes);
      if (next) result.later.push({ person: toPerson(u), freeFromMin: next.startMin });
      else result.busyCount++;
    }

    result.free.sort((a, b) => b.minutesLeft - a.minutesLeft);
    result.later.sort((a, b) => a.freeFromMin - b.freeFromMin);
    return result;
  }

  // ---------- Find a time together ----------

  // The times when I AND all of these friends are free on one day.
  async together(me: string, friendIds: string[], date: string) {
    if (friendIds.includes(me)) throw new BadRequestException('Choose your friends, not yourself');
    this.assertDate(date);

    const myFriends = new Set(await this.friends.friendIds(me));
    if (!friendIds.every((id) => myFriends.has(id))) {
      throw new ForbiddenException('You can only plan with your friends');
    }
    // Belt-and-braces: a blocked pair can never see each other's routine/free time here either.
    const hiddenPeers = new Set(await this.friends.hiddenPeerIds(me));
    if (friendIds.some((id) => hiddenPeers.has(id))) {
      throw new ForbiddenException('You can only plan with your friends');
    }

    // Blocked accounts are left out as if they were not there.
    const chosen = (await this.users.find({ where: { id: In(friendIds) } })).filter((u) => u.status !== 'blocked');
    const hidden = chosen.filter((u) => u.ghostMode === true).map(toPerson);
    const notShared = chosen.filter((u) => u.ghostMode !== true && routineAccess(u, me) === 'none').map(toPerson);
    const visible = chosen.filter((u) => u.ghostMode !== true && routineAccess(u, me) !== 'none');

    const day = dayOfDate(date);
    const myEntries = await this.routine.list(me);
    const base = {
      date,
      day,
      hidden,                              // friends in Ghost Mode: not part of the search
      notShared,                           // friends who keep their routine private from me (R4)
      noRoutine: [] as PersonView[],        // friends without a routine: not part of the search
      needsMyRoutine: myEntries.length === 0,
      people: [] as PersonView[],           // friends that ARE part of the search
      slots: [] as Span[],
    };
    if (base.needsMyRoutine) return base;

    let slots: Span[] = computeFreeSlots(myEntries).filter((s) => s.day === day);
    const included: User[] = [];
    for (const u of visible) {
      const entries = await this.routine.list(u.id);
      if (entries.length === 0) { base.noRoutine.push(toPerson(u)); continue; }
      included.push(u);
      slots = intersect(slots, computeFreeSlots(entries).filter((s) => s.day === day));
    }
    base.people = included.map(toPerson);
    if (included.length === 0) return base;

    // Minus plans they have already agreed, minus times that have passed.
    const plans = await this.acceptedPlans([me, ...included.map((u) => u.id)], date);
    slots = subtract(slots, plans);

    const now = nowInZone(POKE_TIMEZONE);
    if (date === now.date) {
      const firstAllowed = (Math.floor(now.minutes / 5) + 1) * 5; // the next 5-minute mark after now
      slots = slots
        .map((s) => ({ startMin: Math.max(s.startMin, firstAllowed), endMin: s.endMin }))
        .filter((s) => s.startMin < s.endMin);
    }
    base.slots = slots.filter((s) => s.endMin - s.startMin >= MIN_POKE_MIN);
    return base;
  }

  // ---------- helpers ----------

  // Plans that were already agreed (accepted pokes) on one day, for any of these people.
  private acceptedPlans(userIds: string[], date: string) {
    return this.pokes.find({
      where: [
        { senderId: In(userIds), status: 'accepted', date },
        { receiverId: In(userIds), status: 'accepted', date },
      ],
    });
  }

  private assertDate(date: string) {
    if (!isRealDate(date)) throw new BadRequestException('That is not a real date');
    const today = nowInZone(POKE_TIMEZONE).date;
    if (date < today) throw new BadRequestException('That day has already passed');
    if (date > addDays(today, MAX_DAYS_AHEAD)) {
      throw new BadRequestException(`You can only plan up to ${MAX_DAYS_AHEAD} days ahead`);
    }
  }
}
