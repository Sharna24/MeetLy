import { Logger } from '@nestjs/common';
import { DataSource, EntitySubscriberInterface, InsertEvent, UpdateEvent } from 'typeorm';
import { Friendship } from '../../models/entities/friendship.entity';
import { Poke } from '../../models/entities/poke.entity';
import { createNotification } from './notifications.service';

// These two classes WATCH the database. When a friend request or a poke is saved, they create
// the alert. That way the friends and pokes code does not need to know about notifications.
// A problem here must never break the real action, so everything is wrapped in try/catch.
const log = new Logger('Notifications');
const safely = async (what: string, job: () => Promise<void>) => {
  try { await job(); } catch (e) { log.warn(`Could not create the "${what}" notification: ${(e as Error).message}`); }
};

export class FriendshipNotifier implements EntitySubscriberInterface<Friendship> {
  constructor(dataSource: DataSource) { dataSource.subscribers.push(this); }
  listenTo() { return Friendship; }

  // A new request.
  afterInsert(e: InsertEvent<Friendship>) {
    const link = e.entity;
    if (link.status !== 'pending') return;
    return safely('friend_request', () =>
      createNotification(e.manager, { to: link.addresseeId, actorId: link.requesterId, type: 'friend_request' }));
  }

  // A request that was just accepted.
  afterUpdate(e: UpdateEvent<Friendship>) {
    const before = e.databaseEntity, after = e.entity as Friendship | undefined;
    if (!before || !after || before.status !== 'pending' || after.status !== 'accepted') return;
    return safely('friend_accepted', () =>
      createNotification(e.manager, { to: after.requesterId, actorId: after.addresseeId, type: 'friend_accepted' }));
  }
}

export class PokeNotifier implements EntitySubscriberInterface<Poke> {
  constructor(dataSource: DataSource) { dataSource.subscribers.push(this); }
  listenTo() { return Poke; }

  // A new poke.
  afterInsert(e: InsertEvent<Poke>) {
    const p = e.entity;
    return safely('poke_received', () =>
      createNotification(e.manager, { to: p.receiverId, actorId: p.senderId, type: 'poke_received', extra: p.motive }));
  }

  afterUpdate(e: UpdateEvent<Poke>) {
    const before = e.databaseEntity, after = e.entity as Poke | undefined;
    if (!before || !after || before.status !== 'pending') return;
    // "the other person" = whoever did not make the current proposal
    const answerer = before.proposedById === after.senderId ? after.receiverId : after.senderId;

    if (after.status === 'accepted') {
      return safely('poke_accepted', () =>
        createNotification(e.manager, { to: before.proposedById, actorId: answerer, type: 'poke_accepted' }));
    }
    if (after.status === 'rejected') {
      return safely('poke_rejected', () =>
        createNotification(e.manager, { to: before.proposedById, actorId: answerer, type: 'poke_rejected' }));
    }
    if (after.status === 'cancelled') {
      return safely('poke_cancelled', () =>
        createNotification(e.manager, { to: after.receiverId, actorId: after.senderId, type: 'poke_cancelled' }));
    }
    // still pending, but a new time was suggested by the other person
    if (after.status === 'pending' && after.proposedById !== before.proposedById) {
      return safely('poke_counter', () =>
        createNotification(e.manager, { to: before.proposedById, actorId: after.proposedById, type: 'poke_counter' }));
    }
  }
}
