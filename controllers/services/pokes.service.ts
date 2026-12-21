import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { addDays, dayOfDate, isRealDate, nowInZone } from '../../backend/src/common/dates';
import { covers, intersect, subtract } from '../../backend/src/common/slots';
import {
  MAX_COUNTERS, MAX_DAYS_AHEAD, MAX_PENDING_PER_FRIEND, MAX_POKE_MIN, MIN_POKE_MIN, POKE_TIMEZONE,
} from '../../backend/src/config/poke.config';
import { CounterPokeDto } from '../../models/dtos/counter-poke.dto';
import { CreatePokeDto } from '../../models/dtos/create-poke.dto';
import { Poke } from '../../models/entities/poke.entity';
import { FreeTimeService } from './free-time.service';
import { FriendsService, toPerson } from './friends.service';
import { UsersService } from './users.service';
import { VisibilityService } from './visibility.service';

@Injectable()
export class PokesService {
  constructor(
    @InjectRepository(Poke) private readonly pokes: Repository<Poke>,
    private readonly friends: FriendsService,
    private readonly freeTime: FreeTimeService,
    private readonly users: UsersService,
    private readonly visibility: VisibilityService,
  ) {}

  // ---------- reading ----------

  // Everything the Pokes page needs in one call, sorted into the boxes the page shows.
  async overview(me: string) {
    const now = nowInZone(POKE_TIMEZONE);
    // A block in either direction hides the conversation: drop pokes with that person.
    const hidden = new Set(await this.friends.hiddenPeerIds(me));
    const rows = (await this.pokes.find({
      where: [{ senderId: me }, { receiverId: me }],
      relations: { sender: true, receiver: true },
      order: { updatedAt: 'DESC' },
    })).filter((p) => !hidden.has(p.senderId === me ? p.receiverId : p.senderId));
    const views = rows.map((p) => this.view(p, me, now));
    const byTime = (a: { date: string; startMin: number }, b: { date: string; startMin: number }) =>
      a.date.localeCompare(b.date) || a.startMin - b.startMin;

    return {
      today: now.date,
      lastDay: addDays(now.date, MAX_DAYS_AHEAD),
      // my turn to answer
      needsMyAnswer: views.filter((v) => v.status === 'pending' && !v.expired && !v.proposedByMe).sort(byTime),
      // I am waiting for the other person
      waitingForThem: views.filter((v) => v.status === 'pending' && !v.expired && v.proposedByMe).sort(byTime),
      // agreed plans that have not happened yet
      upcoming: views.filter((v) => v.status === 'accepted' && !v.finished).sort(byTime),
      // everything else: rejected, cancelled, unanswered and too late, or already happened
      history: views
        .filter((v) => v.status === 'rejected' || v.status === 'cancelled' || v.expired || v.finished)
        .slice(0, 30),
    };
  }

  // The number on the menu badge: how many pokes wait for my answer.
  async summary(me: string) {
    const { needsMyAnswer } = await this.overview(me);
    return { needsAnswer: needsMyAnswer.length };
  }

  // When are me and this friend BOTH free on this day?
  async sharedFree(me: string, friendId: string, date: string) {
    await this.requireFriends(me, friendId);
    this.assertDate(date);
    // Ghost Mode: the friend's free slots are hidden from everyone else.
    if (await this.users.isGhostMode(friendId)) {
      throw new ForbiddenException('This friend is in Ghost Mode, so their free time is hidden right now');
    }
    await this.assertShared(me, friendId);
    return { date, day: dayOfDate(date), slots: await this.availableSlots(me, friendId, date) };
  }

  // ---------- sending and answering ----------

  async create(me: string, dto: CreatePokeDto) {
    await this.requireFriends(me, dto.friendId);
    // Ghost Mode: a hidden friend cannot receive new pokes.
    if (await this.users.isGhostMode(dto.friendId)) {
      throw new ForbiddenException('This friend is in Ghost Mode and cannot receive pokes right now');
    }
    await this.assertShared(me, dto.friendId);
    await this.assertSlot(me, dto.friendId, dto.date, dto.startMin, dto.endMin);

    const now = nowInZone(POKE_TIMEZONE);
    const waiting = (await this.pokes.find({ where: { senderId: me, receiverId: dto.friendId, status: 'pending' } }))
      .filter((p) => !this.isExpired(p, now));
    if (waiting.length >= MAX_PENDING_PER_FRIEND) {
      throw new ConflictException(`You already have ${MAX_PENDING_PER_FRIEND} unanswered pokes for this friend. Wait for an answer first`);
    }

    const saved = await this.pokes.save(
      this.pokes.create({
        senderId: me,
        receiverId: dto.friendId,
        motive: dto.motive,
        date: dto.date,
        startMin: dto.startMin,
        endMin: dto.endMin,
        proposedById: me,
      }),
    );
    return { id: saved.id, status: saved.status };
  }

  // Say yes to the current time. Only the person whose turn it is can do this.
  async accept(me: string, id: string) {
    const poke = await this.turn(me, id);
    // The routines may have changed since the poke was sent: check that you are STILL both free.
    await this.assertSlot(poke.senderId, poke.receiverId, poke.date, poke.startMin, poke.endMin);
    poke.status = 'accepted';
    poke.respondedAt = new Date();
    await this.pokes.save(poke);
    return { id: poke.id, status: poke.status };
  }

  async reject(me: string, id: string) {
    const poke = await this.turn(me, id);
    poke.status = 'rejected';
    poke.respondedAt = new Date();
    await this.pokes.save(poke);
    return { id: poke.id, status: poke.status };
  }

  // "How about this time instead?" The turn then passes to the other person.
  async counter(me: string, id: string, dto: CounterPokeDto) {
    const poke = await this.turn(me, id);
    const otherId = poke.senderId === me ? poke.receiverId : poke.senderId;
    // A counter is a new incoming poke for the other person, so Ghost Mode blocks it.
    if (await this.users.isGhostMode(otherId)) {
      throw new ForbiddenException('This friend is in Ghost Mode and cannot receive new pokes right now');
    }
    // A new time is checked against their free time, so it must respect their routine sharing (R4).
    await this.assertShared(me, otherId);
    if (poke.round >= MAX_COUNTERS) {
      throw new ConflictException(`The time was already changed ${MAX_COUNTERS} times. Accept it, reject it, or send a new poke`);
    }
    if (dto.date === poke.date && dto.startMin === poke.startMin && dto.endMin === poke.endMin) {
      throw new BadRequestException('That is the same time. Accept it instead');
    }
    await this.assertSlot(poke.senderId, poke.receiverId, dto.date, dto.startMin, dto.endMin);
    poke.date = dto.date;
    poke.startMin = dto.startMin;
    poke.endMin = dto.endMin;
    poke.proposedById = me;
    poke.round += 1;
    await this.pokes.save(poke);
    return { id: poke.id, status: poke.status, round: poke.round };
  }

  // The sender takes the poke back (only while nobody has said yes or no).
  async cancel(me: string, id: string) {
    const poke = await this.mine(me, id);
    if (poke.senderId !== me) throw new ForbiddenException('Only the person who sent the poke can cancel it');
    if (poke.status !== 'pending') throw new ConflictException(`This poke was already ${poke.status}`);
    poke.status = 'cancelled';
    poke.respondedAt = new Date();
    await this.pokes.save(poke);
    return { id: poke.id, status: poke.status };
  }

  // ---------- rules used above ----------

  // R4 Routine sharing: a friend who shares nothing with me hides their free time too,
  // so I cannot see it or plan a time with them (checking a guessed time would give it away).
  private async assertShared(me: string, friendId: string) {
    if (await this.visibility.hidesRoutineFrom(friendId, me)) {
      throw new ForbiddenException('This friend keeps their routine private, so you cannot see when they are free');
    }
  }

  // Pokes are only for friends (and never for yourself).
  private async requireFriends(me: string, friendId: string) {
    if (friendId === me) throw new BadRequestException('You cannot poke yourself');
    if (!(await this.friends.areFriends(me, friendId))) {
      // Blocked pairs cannot see each other's free time or send pokes.
      if (await this.friends.areBlocked(me, friendId)) {
        throw new ForbiddenException('You cannot plan with this user because of a block');
      }
      throw new ForbiddenException('You can only plan with your friends');
    }
  }

  // The date must be real, not in the past, and not too far away.
  private assertDate(date: string) {
    if (!isRealDate(date)) throw new BadRequestException('That is not a real date');
    const today = nowInZone(POKE_TIMEZONE).date;
    if (date < today) throw new BadRequestException('That day has already passed');
    if (date > addDays(today, MAX_DAYS_AHEAD)) {
      throw new BadRequestException(`You can only plan up to ${MAX_DAYS_AHEAD} days ahead`);
    }
  }

  // The time must be sensible AND fall inside a time when both people are free.
  private async assertSlot(a: string, b: string, date: string, startMin: number, endMin: number) {
    this.assertDate(date);
    if (endMin <= startMin) throw new BadRequestException('The end time must be after the start time');
    if (endMin - startMin < MIN_POKE_MIN) throw new BadRequestException(`A hangout lasts at least ${MIN_POKE_MIN} minutes`);
    if (endMin - startMin > MAX_POKE_MIN) throw new BadRequestException(`A hangout lasts at most ${MAX_POKE_MIN / 60} hours`);
    const now = nowInZone(POKE_TIMEZONE);
    if (date === now.date && startMin <= now.minutes) throw new BadRequestException('That time has already passed');

    const slots = await this.availableSlots(a, b, date);
    if (!covers(slots, startMin, endMin)) {
      throw new ConflictException('You are not both free at that time. Pick one of the free times shown');
    }
  }

  // The free times two people share on one date:
  // (my free time) AND (their free time), minus plans already agreed, minus times that have passed.
  private async availableSlots(a: string, b: string, date: string) {
    const day = dayOfDate(date);
    const [fa, fb] = await Promise.all([this.freeTime.forUser(a), this.freeTime.forUser(b)]);
    let slots = intersect(fa.slots.filter((s) => s.day === day), fb.slots.filter((s) => s.day === day));

    const plans = await this.pokes.find({
      where: [
        { senderId: a, status: 'accepted', date }, { receiverId: a, status: 'accepted', date },
        { senderId: b, status: 'accepted', date }, { receiverId: b, status: 'accepted', date },
      ],
    });
    slots = subtract(slots, plans);

    const now = nowInZone(POKE_TIMEZONE);
    if (date === now.date) {
      const firstAllowed = (Math.floor(now.minutes / 5) + 1) * 5; // the next 5-minute mark after now
      slots = slots
        .map((s) => ({ startMin: Math.max(s.startMin, firstAllowed), endMin: s.endMin }))
        .filter((s) => s.startMin < s.endMin);
    }
    return slots.filter((s) => s.endMin - s.startMin >= MIN_POKE_MIN);
  }

  // A poke that I am part of. Someone else's poke looks like it does not exist.
  private async mine(me: string, id: string) {
    const poke = await this.pokes.findOne({ where: { id }, relations: { sender: true, receiver: true } });
    if (!poke || (poke.senderId !== me && poke.receiverId !== me)) throw new NotFoundException('Poke not found');
    return poke;
  }

  // A poke that I may answer right now: still open, not too late, still friends, and my turn.
  private async turn(me: string, id: string) {
    const poke = await this.mine(me, id);
    if (poke.status !== 'pending') throw new ConflictException(`This poke was already ${poke.status}`);
    if (this.isExpired(poke, nowInZone(POKE_TIMEZONE))) throw new ConflictException('This poke has passed. Send a new one');
    const otherId = poke.senderId === me ? poke.receiverId : poke.senderId;
    if (await this.friends.areBlocked(me, otherId)) {
      throw new ForbiddenException('You cannot respond to this poke because of a block');
    }
    if (!(await this.friends.areFriends(me, otherId))) throw new ForbiddenException('You are no longer friends');
    if (poke.proposedById === me) throw new ForbiddenException('You are waiting for the other person to answer');
    return poke;
  }

  // Unanswered and the start time has gone by.
  private isExpired(p: Poke, now: { date: string; minutes: number }) {
    return p.status === 'pending' && (p.date < now.date || (p.date === now.date && p.startMin <= now.minutes));
  }

  // An agreed plan whose end time has gone by.
  private isFinished(p: Poke, now: { date: string; minutes: number }) {
    return p.status === 'accepted' && (p.date < now.date || (p.date === now.date && p.endMin <= now.minutes));
  }

  private view(p: Poke, me: string, now: { date: string; minutes: number }) {
    const iAmSender = p.senderId === me;
    return {
      id: p.id,
      other: toPerson(iAmSender ? p.receiver : p.sender),
      iAmSender,
      motive: p.motive,
      date: p.date,
      day: dayOfDate(p.date),
      startMin: p.startMin,
      endMin: p.endMin,
      status: p.status,
      proposedByMe: p.proposedById === me,
      round: p.round,
      expired: this.isExpired(p, now),
      finished: this.isFinished(p, now),
      updatedAt: p.updatedAt,
    };
  }
}
