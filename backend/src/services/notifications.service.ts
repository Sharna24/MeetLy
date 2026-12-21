import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, IsNull, Not, Repository } from 'typeorm';
import { Notification, NotificationType } from '../models/notification.entity';
import { User } from '../models/user.entity';
import { RealtimeService } from './realtime.service';

// Each person keeps at most this many alerts. Older ones are removed automatically.
export const MAX_NOTIFICATIONS = 100;
const SHOW_LATEST = 50;

// The words and the page for each kind of alert. `extra` is a short detail, like the poke's motive.
export function describe(type: NotificationType, who: string, extra?: string): { message: string; link: string } {
  switch (type) {
    case 'friend_request': return { message: `${who} sent you a friend request`, link: '/friends' };
    case 'friend_accepted': return { message: `${who} accepted your friend request`, link: '/friends' };
    case 'poke_received': return { message: `${who} poked you${extra ? `: "${extra}"` : ''}`, link: '/pokes' };
    case 'poke_accepted': return { message: `${who} accepted your poke`, link: '/pokes' };
    case 'poke_rejected': return { message: `${who} turned down your poke`, link: '/pokes' };
    case 'poke_counter': return { message: `${who} suggested another time for your poke`, link: '/pokes' };
    case 'poke_cancelled': return { message: `${who} took back their poke`, link: '/pokes' };
    case 'task_assigned': return { message: `${who} assigned you an admin task`, link: '/admin/tasks' };
    case 'task_due_soon': return { message: `${who}: a task is due soon`, link: '/admin/tasks' };
    case 'task_overdue': return { message: `${who}: a task is overdue`, link: '/admin/tasks' };
    case 'account_warning': return { message: `${who} sent you a moderation warning`, link: '/notifications' };
    case 'account_suspended': return { message: `Your account was suspended by ${who}`, link: '/notifications' };
    case 'report_outcome': return { message: `${who}: update on your report`, link: '/notifications' };
    case 'report_received': return { message: `${who} filed a report that needs review`, link: '/admin/reports' };
  }
}

// Saves one alert. It runs inside the same database transaction as the thing that caused it,
// so there is never an alert for something that did not really happen.
export async function createNotification(
  manager: EntityManager,
  input: { to: string; actorId: string; type: NotificationType; extra?: string },
) {
  if (input.to === input.actorId) return; // never alert someone about their own action
  const actor = await manager.findOne(User, { where: { id: input.actorId }, select: ['id', 'name', 'email'] });
  const who = actor?.name || actor?.email || 'Someone';
  const { message, link } = describe(input.type, who, input.extra);
  await manager.save(
    manager.create(Notification, {
      userId: input.to,
      actorId: actor ? actor.id : null,
      type: input.type,
      message: message.slice(0, 240),
      link,
      readAt: null,
    }),
  );
  // Keep only the newest MAX_NOTIFICATIONS for this person.
  await manager.query(
    `DELETE FROM notifications WHERE "userId" = $1 AND id NOT IN (
       SELECT id FROM notifications WHERE "userId" = $1 ORDER BY "createdAt" DESC, id DESC LIMIT ${MAX_NOTIFICATIONS})`,
    [input.to],
  );
}

@Injectable()
export class NotificationsService {
  constructor(
    @InjectRepository(Notification) private readonly items: Repository<Notification>,
    private readonly realtime: RealtimeService,
  ) {}

  // Save an alert written by another service (the task scheduler, for example) and push it
  // to every open browser tab of each recipient. Unlike createNotification(), the wording
  // is supplied by the caller and there may be more than one recipient.
  async notify(input: {
    to: string[];
    type: NotificationType;
    message: string;
    link: string;
    actorId?: string | null;
  }) {
    const recipients = [...new Set(input.to)].filter(Boolean);
    if (recipients.length === 0) return;

    const rows = recipients.map((userId) =>
      this.items.create({
        userId,
        actorId: input.actorId ?? null,
        type: input.type,
        message: input.message.slice(0, 240),
        link: input.link.slice(0, 100),
        readAt: null,
      }),
    );
    const saved = await this.items.save(rows);

    for (const n of saved) {
      await this.trim(n.userId);
      this.realtime.emitToUsers([n.userId], 'notification:new', {
        id: n.id,
        type: n.type,
        message: n.message,
        link: n.link,
        read: false,
        createdAt: n.createdAt,
        actor: null,
      });
    }
  }

  // Keep only the newest MAX_NOTIFICATIONS for one person.
  private trim(userId: string) {
    return this.items.query(
      `DELETE FROM notifications WHERE "userId" = $1 AND id NOT IN (
         SELECT id FROM notifications WHERE "userId" = $1 ORDER BY "createdAt" DESC, id DESC LIMIT ${MAX_NOTIFICATIONS})`,
      [userId],
    );
  }

  // Everything the Notifications page needs.
  async list(me: string) {
    const rows = await this.items.find({
      where: { userId: me },
      relations: { actor: true },
      order: { createdAt: 'DESC', id: 'DESC' },
      take: SHOW_LATEST,
    });
    return {
      unread: await this.unread(me),
      items: rows.map((n) => ({
        id: n.id,
        type: n.type,
        message: n.message,
        link: n.link,
        read: n.readAt !== null,
        createdAt: n.createdAt,
        actor: n.actor ? { id: n.actor.id, name: n.actor.name, avatarUrl: n.actor.avatarUrl } : null,
      })),
    };
  }

  // The number on the menu badge.
  unread(me: string) {
    return this.items.count({ where: { userId: me, readAt: IsNull() } });
  }

  async markRead(me: string, id: string) {
    const n = await this.mine(me, id);
    if (n.readAt === null) await this.items.update(n.id, { readAt: new Date() });
    return { id: n.id, read: true };
  }

  async markAllRead(me: string) {
    const r = await this.items.update({ userId: me, readAt: IsNull() }, { readAt: new Date() });
    return { marked: r.affected ?? 0 };
  }

  async remove(me: string, id: string) {
    const n = await this.mine(me, id);
    await this.items.delete(n.id);
    return { id: n.id, deleted: true };
  }

  // Remove every alert I have already read.
  async clearRead(me: string) {
    const r = await this.items.delete({ userId: me, readAt: Not(IsNull()) });
    return { deleted: r.affected ?? 0 };
  }

  // An alert that is mine. Someone else's alert looks like it does not exist.
  private async mine(me: string, id: string) {
    const n = await this.items.findOneBy({ id, userId: me });
    if (!n) throw new NotFoundException('Notification not found');
    return n;
  }
}
