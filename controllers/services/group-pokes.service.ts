import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { addDays, dayOfDate, isRealDate, nowInZone } from '../../backend/src/common/dates';
import { rangesOverlap } from '../../backend/src/common/time';
import { GroupPokeAnswer, MAX_OPEN_GROUP_POKES } from '../../backend/src/config/group-poke.config';
import { MAX_DAYS_AHEAD, MAX_POKE_MIN, MIN_POKE_MIN, POKE_TIMEZONE } from '../../backend/src/config/poke.config';
import { CreateGroupPokeDto } from '../../models/dtos/create-group-poke.dto';
import { ReplyGroupPokeDto } from '../../models/dtos/reply-group-poke.dto';
import { GroupPoke } from '../../models/entities/group-poke.entity';
import { GroupPokeInvitee } from '../../models/entities/group-poke-invitee.entity';
import { NotificationType } from '../../models/entities/notification.entity';
import { User } from '../../models/entities/user.entity';
import { FriendsService, toPerson } from './friends.service';
import { NotificationsService } from './notifications.service';
import { RoutineService } from './routine.service';
import { UsersService } from './users.service';

type Now = { date: string; minutes: number };

// GROUP POKES (F18): poke several friends at once and collect their answers in one place.
//   organizer: makes it, then confirms the plan (when someone said yes) or cancels it
//   invited friend: answers yes / no / "how about this time instead?", with a note; can change the answer until it is closed
// Everybody in the poke sees every answer (that is the "one thread").
@Injectable()
export class GroupPokesService {
  constructor(
    @InjectRepository(GroupPoke) private readonly pokes: Repository<GroupPoke>,
    @InjectRepository(GroupPokeInvitee) private readonly invitees: Repository<GroupPokeInvitee>,
    @InjectRepository(User) private readonly users: Repository<User>,
    private readonly friends: FriendsService,
    private readonly routine: RoutineService,
    private readonly userService: UsersService,
    private readonly notifications: NotificationsService,
  ) {}

  // ---------- reading ----------

  // Every group poke I made or was invited to (the last 30 days and everything still to come), soonest first.
  async overview(me: string) {
    const now = nowInZone(POKE_TIMEZONE);
    const hidden = new Set(await this.friends.hiddenPeerIds(me)); // a block hides the poke
    const rows = await this.loadWhere(
      `(p."organizerId" = :me OR EXISTS (SELECT 1 FROM group_poke_invitees x WHERE x."pokeId" = p.id AND x."userId" = :me)) AND p.date >= :since`,
      { me, since: addDays(now.date, -30) },
    );
    return {
      today: now.date,
      lastDay: addDays(now.date, MAX_DAYS_AHEAD),
      pokes: rows.filter((p) => !hidden.has(p.organizerId)).map((p) => this.view(p, me, now, hidden)),
    };
  }

  // ---------- making and answering ----------

  async create(me: string, dto: CreateGroupPokeDto) {
    const ids = [...new Set(dto.friendIds)];
    if (ids.includes(me)) throw new BadRequestException('You cannot poke yourself');
    if (ids.length < 2) throw new BadRequestException('Pick at least 2 different friends');

    const mine = new Set(await this.friends.friendIds(me));
    if (ids.some((i) => !mine.has(i))) throw new ForbiddenException('You can only poke your friends');
    const people = await this.users.find({ where: ids.map((id) => ({ id })) });
    if (people.length !== ids.length || people.some((u) => u.status === 'blocked')) throw new ForbiddenException('You can only poke your friends');
    // Ghost Mode: a hidden friend cannot receive pokes. We do not say who, so Ghost Mode stays private.
    for (const id of ids) {
      if (await this.userService.isGhostMode(id)) throw new ForbiddenException('One of the friends you picked cannot receive pokes right now');
    }

    const now = nowInZone(POKE_TIMEZONE);
    this.assertWindow(dto.date, dto.startMin, dto.endMin, now);
    await this.assertNoClass(me, dto.date, dto.startMin, dto.endMin, 'You have');

    const open = (await this.pokes.find({ where: { organizerId: me, status: 'open' } })).filter((p) => !this.isExpired(p, now));
    if (open.length >= MAX_OPEN_GROUP_POKES) {
      throw new ConflictException(`You already have ${MAX_OPEN_GROUP_POKES} group pokes waiting. Confirm or cancel one first`);
    }

    const saved = await this.pokes.manager.transaction(async (db) => {
      const p = await db.save(db.create(GroupPoke, { organizerId: me, motive: dto.motive, date: dto.date, startMin: dto.startMin, endMin: dto.endMin }));
      await db.save(ids.map((userId) => db.create(GroupPokeInvitee, { pokeId: p.id, userId, answer: 'pending' })));
      return p;
    });

    const who = await this.nameOf(me);
    await this.notify(ids, 'poke_received', `${who} invited you to a group poke: "${dto.motive}"`, me);
    return this.viewOf(me, saved.id);
  }

  // An invited friend answers (and may change the answer later, until the poke is closed).
  async reply(me: string, id: string, dto: ReplyGroupPokeDto) {
    const poke = await this.load(id);
    const mine = poke?.invitees.find((i) => i.userId === me);
    if (!poke || !mine) throw new NotFoundException('Group poke not found');
    await this.assertStillFriends(me, poke.organizerId);
    this.assertOpen(poke);

    const now = nowInZone(POKE_TIMEZONE);
    if (this.isExpired(poke, now)) throw new ConflictException('This group poke has passed');

    mine.answer = dto.answer;
    mine.note = dto.note ? dto.note : null;
    mine.suggestDate = mine.suggestStartMin = mine.suggestEndMin = null;
    if (dto.answer === 'yes') {
      await this.assertNoClass(me, poke.date, poke.startMin, poke.endMin, 'You have');
    } else if (dto.answer === 'suggest') {
      if (dto.date === undefined || dto.startMin === undefined || dto.endMin === undefined) {
        throw new BadRequestException('Say which day and time you suggest');
      }
      if (dto.date === poke.date && dto.startMin === poke.startMin && dto.endMin === poke.endMin) {
        throw new BadRequestException('That is the same time. Answer yes instead');
      }
      this.assertWindow(dto.date, dto.startMin, dto.endMin, now);
      await this.assertNoClass(me, dto.date, dto.startMin, dto.endMin, 'You have');
      mine.suggestDate = dto.date;
      mine.suggestStartMin = dto.startMin;
      mine.suggestEndMin = dto.endMin;
    }
    mine.respondedAt = new Date();
    await this.invitees.save(mine);

    const who = await this.nameOf(me);
    const text: Record<string, [NotificationType, string]> = {
      yes: ['poke_accepted', `${who} is in for your group poke "${poke.motive}"`],
      no: ['poke_rejected', `${who} can't make your group poke "${poke.motive}"`],
      suggest: ['poke_counter', `${who} suggested another time for your group poke "${poke.motive}"`],
    };
    await this.notify([poke.organizerId], text[dto.answer][0], text[dto.answer][1], me);
    return this.viewOf(me, id);
  }

  // The organizer decides: the plan is on. Needs at least one "yes". Friends who said yes are told.
  async confirm(me: string, id: string) {
    const poke = await this.organized(me, id);
    this.assertOpen(poke);
    if (this.isExpired(poke, nowInZone(POKE_TIMEZONE))) throw new ConflictException('This group poke has passed');
    const yes = poke.invitees.filter((i) => i.answer === 'yes');
    if (yes.length === 0) throw new ConflictException('Nobody said yes yet');
    poke.status = 'confirmed';
    await this.pokes.save(poke);
    const who = await this.nameOf(me);
    await this.notify(yes.map((i) => i.userId), 'poke_accepted', `${who} confirmed the group poke "${poke.motive}"`, me);
    return this.viewOf(me, id);
  }

  // The organizer takes it back. Friends who did not say no are told.
  async cancel(me: string, id: string) {
    const poke = await this.organized(me, id);
    if (poke.status === 'cancelled') throw new ConflictException('This group poke was already cancelled');
    poke.status = 'cancelled';
    await this.pokes.save(poke);
    const who = await this.nameOf(me);
    await this.notify(poke.invitees.filter((i) => i.answer !== 'no').map((i) => i.userId), 'poke_cancelled', `${who} cancelled the group poke "${poke.motive}"`, me);
    return this.viewOf(me, id);
  }

  // ---------- rules used above ----------

  // The day must be real, not in the past, not too far away; the time must make sense and not have started.
  private assertWindow(date: string, startMin: number, endMin: number, now: Now) {
    if (!isRealDate(date)) throw new BadRequestException('That is not a real date');
    if (date < now.date) throw new BadRequestException('That day has already passed');
    if (date > addDays(now.date, MAX_DAYS_AHEAD)) throw new BadRequestException(`You can only plan up to ${MAX_DAYS_AHEAD} days ahead`);
    if (endMin <= startMin) throw new BadRequestException('The end time must be after the start time');
    if (endMin - startMin < MIN_POKE_MIN) throw new BadRequestException(`A hangout lasts at least ${MIN_POKE_MIN} minutes`);
    if (endMin - startMin > MAX_POKE_MIN) throw new BadRequestException(`A hangout lasts at most ${MAX_POKE_MIN / 60} hours`);
    if (date === now.date && startMin <= now.minutes) throw new BadRequestException('That time has already passed');
  }

  // A person cannot be at a group poke while they are in class.
  private async assertNoClass(userId: string, date: string, startMin: number, endMin: number, subject: string) {
    const day = dayOfDate(date);
    const clash = (await this.routine.list(userId)).find((e) => e.dayOfWeek === day && rangesOverlap(e.startMin, e.endMin, startMin, endMin));
    if (clash) throw new ConflictException(`${subject} ${clash.courseCode} at that time`);
  }

  private assertOpen(p: GroupPoke) {
    if (p.status !== 'open') throw new ConflictException(`This group poke was already ${p.status}`);
  }

  private async assertStillFriends(me: string, otherId: string) {
    if (await this.friends.areFriends(me, otherId)) return;
    if (await this.friends.areBlocked(me, otherId)) throw new ForbiddenException('You cannot respond to this group poke because of a block');
    throw new ForbiddenException('You are no longer friends');
  }

  // A group poke that I made. Someone else's looks like it does not exist.
  private async organized(me: string, id: string) {
    const p = await this.load(id);
    if (!p || (p.organizerId !== me && !p.invitees.some((i) => i.userId === me))) throw new NotFoundException('Group poke not found');
    if (p.organizerId !== me) throw new ForbiddenException('Only the person who made the group poke can do this');
    return p;
  }

  private isExpired(p: Pick<GroupPoke, 'status' | 'date' | 'startMin'>, now: Now) {
    return p.status === 'open' && (p.date < now.date || (p.date === now.date && p.startMin <= now.minutes));
  }

  private isFinished(p: Pick<GroupPoke, 'status' | 'date' | 'endMin'>, now: Now) {
    return p.status === 'confirmed' && (p.date < now.date || (p.date === now.date && p.endMin <= now.minutes));
  }

  // ---------- loading and showing ----------

  private loadWhere(where: string, params: Record<string, unknown>) {
    return this.pokes
      .createQueryBuilder('p')
      .innerJoinAndSelect('p.organizer', 'o')
      .leftJoinAndSelect('p.invitees', 'i')
      .leftJoinAndSelect('i.user', 'u')
      .where(where, params)
      .orderBy('p.date', 'ASC')
      .addOrderBy('p.startMin', 'ASC')
      .getMany();
  }

  private async load(id: string) {
    return (await this.loadWhere('p.id = :id', { id }))[0] ?? null;
  }

  private async viewOf(me: string, id: string) {
    const p = await this.load(id);
    if (!p) throw new NotFoundException('Group poke not found');
    return this.view(p, me, nowInZone(POKE_TIMEZONE), new Set(await this.friends.hiddenPeerIds(me)));
  }

  // The poke as the browser sees it: the plan, and every invited friend's answer.
  private view(p: GroupPoke, me: string, now: Now, hidden: Set<string>) {
    const invitees = p.invitees
      .filter((i) => i.userId === me || (!hidden.has(i.userId) && i.user.status !== 'blocked'))
      .sort((a, b) => (a.user.name ?? a.user.email).localeCompare(b.user.name ?? b.user.email))
      .map((i) => ({
        person: toPerson(i.user),
        answer: i.answer,
        note: i.note,
        suggestDate: i.suggestDate,
        suggestStartMin: i.suggestStartMin,
        suggestEndMin: i.suggestEndMin,
        respondedAt: i.respondedAt,
      }));
    const count = (a: GroupPokeAnswer) => invitees.filter((i) => i.answer === a).length;
    return {
      id: p.id,
      organizer: toPerson(p.organizer),
      iAmOrganizer: p.organizerId === me,
      motive: p.motive,
      date: p.date,
      day: dayOfDate(p.date),
      startMin: p.startMin,
      endMin: p.endMin,
      status: p.status,
      expired: this.isExpired(p, now),
      finished: this.isFinished(p, now),
      myAnswer: (p.invitees.find((i) => i.userId === me)?.answer ?? null) as GroupPokeAnswer | null,
      counts: { yes: count('yes'), no: count('no'), suggest: count('suggest'), pending: count('pending') },
      invitees,
    };
  }

  private async nameOf(userId: string) {
    const u = await this.users.findOne({ where: { id: userId }, select: ['id', 'name', 'email'] });
    return u?.name || u?.email || 'Someone';
  }

  // A problem with an alert must never break the real action.
  private async notify(to: string[], type: NotificationType, message: string, actorId: string) {
    try {
      await this.notifications.notify({ to, type, message, link: '/group-pokes', actorId });
    } catch {
      /* the answer is saved anyway */
    }
  }
}
