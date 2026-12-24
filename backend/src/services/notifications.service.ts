import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, In, IsNull, Not, Repository } from 'typeorm';
import { AdminNotification } from '../models/admin-notification.entity';
import {
  ADMIN_NOTIFICATION_TYPES,
  AdminNotificationType,
  isAdminNotificationType,
  Notification,
  NotificationType,
  USER_NOTIFICATION_TYPES,
  UserNotificationType,
} from '../models/notification.entity';
import { User } from '../models/user.entity';
import { RealtimeService } from './realtime.service';

// Each person keeps at most this many alerts per bucket (user vs admin). Older ones are removed automatically.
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
    case 'friend_post': return { message: `${who} shared a new post${extra ? `: "${extra}"` : ''}`, link: '/feed' };
    case 'post_comment': return { message: `${who} commented on your post${extra ? `: "${extra}"` : ''}`, link: '/feed' };
    case 'chat_message': return { message: `${who} sent you a message${extra ? `: "${extra}"` : ''}`, link: '/chat' };
    case 'task_assigned': return { message: `${who} assigned you an admin task`, link: '/admin/tasks' };
    case 'task_due_soon': return { message: `${who}: a task is due soon`, link: '/admin/tasks' };
    case 'task_overdue': return { message: `${who}: a task is overdue`, link: '/admin/tasks' };
    case 'account_warning': return { message: `${who} sent you a moderation warning`, link: '/notifications' };
    case 'account_suspended': return { message: `Your account was suspended by ${who}`, link: '/notifications' };
    case 'report_outcome': return { message: `${who}: update on your report`, link: '/notifications' };
    case 'badge_request': return { message: `${who} offered you a badge${extra ? `: ${extra}` : ''}`, link: '/profile' };
    case 'sos_alert': return { message: `${who} needs help and sent you an SOS alert`, link: '/sos' };
    case 'report_received': return { message: `${who} filed a report that needs review`, link: '/admin/reports' };
  }
}

// Saves one user-facing alert inside the same database transaction as the action that caused it.
// Admin alerts go through NotificationsService.notify() into the separate admin_notifications table.
export async function createNotification(
  manager: EntityManager,
  input: { to: string; actorId: string; type: UserNotificationType; extra?: string },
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
    @InjectRepository(AdminNotification) private readonly adminItems: Repository<AdminNotification>,
    private readonly realtime: RealtimeService,
  ) {}

  // Save an alert written by another service and route it to the right separate table:
  //   - admin alert types -> admin_notifications table + "admin-notification:new" socket event
  //   - user alert types  -> notifications table       + "notification:new" socket event
  async notify(input: {
    to: string[];
    type: NotificationType;
    message: string;
    link: string;
    actorId?: string | null;
  }) {
    const recipients = [...new Set(input.to)].filter(Boolean);
    if (recipients.length === 0) return;

    if (isAdminNotificationType(input.type)) {
      const rows = recipients.map((userId) =>
        this.adminItems.create({
          userId,
          actorId: input.actorId ?? null,
          type: input.type as AdminNotificationType,
          message: input.message.slice(0, 240),
          link: input.link.slice(0, 100),
          readAt: null,
        }),
      );
      const saved = await this.adminItems.save(rows);

      for (const n of saved) {
        await this.trimAdmin(n.userId);
        this.realtime.emitToUsers([n.userId], 'admin-notification:new', {
          id: n.id,
          type: n.type,
          message: n.message,
          link: n.link,
          read: false,
          createdAt: n.createdAt,
          actor: null,
        });
      }
      return;
    }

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

  // Upserts an unread chat-message notification per (receiver, sender) so a rapid conversation
  // keeps one up-to-date unread alert in the user's Notifications page instead of flooding it.
  async notifyChatMessage(input: { to: string; from: string; message: string; link: string }) {
    const existing = await this.items.findOne({
      where: { userId: input.to, actorId: input.from, type: 'chat_message', readAt: IsNull() },
      order: { createdAt: 'DESC' },
    });
    let saved: Notification;
    if (existing) {
      existing.message = input.message.slice(0, 240);
      existing.link = input.link.slice(0, 100);
      existing.createdAt = new Date();
      saved = await this.items.save(existing);
    } else {
      saved = await this.items.save(
        this.items.create({
          userId: input.to,
          actorId: input.from,
          type: 'chat_message',
          message: input.message.slice(0, 240),
          link: input.link.slice(0, 100),
          readAt: null,
        }),
      );
      await this.trim(input.to);
    }
    this.realtime.emitToUsers([input.to], 'notification:new', {
      id: saved.id,
      type: saved.type,
      message: saved.message,
      link: saved.link,
      read: false,
      createdAt: saved.createdAt,
      actor: null,
    });
  }

  // When a user opens a chat thread, mark unread chat alerts from that friend as read too.
  async markChatRead(me: string, friendId: string) {
    await this.items.update(
      { userId: me, actorId: friendId, type: 'chat_message', readAt: IsNull() },
      { readAt: new Date() },
    );
  }

  private trim(userId: string) {
    return this.items.query(
      `DELETE FROM notifications WHERE "userId" = $1 AND id NOT IN (
         SELECT id FROM notifications WHERE "userId" = $1 ORDER BY "createdAt" DESC, id DESC LIMIT ${MAX_NOTIFICATIONS})`,
      [userId],
    );
  }

  private trimAdmin(userId: string) {
    return this.adminItems.query(
      `DELETE FROM admin_notifications WHERE "userId" = $1 AND id NOT IN (
         SELECT id FROM admin_notifications WHERE "userId" = $1 ORDER BY "createdAt" DESC, id DESC LIMIT ${MAX_NOTIFICATIONS})`,
      [userId],
    );
  }

  private serialize(rows: (Notification | AdminNotification)[]) {
    return rows.map((n) => ({
      id: n.id,
      type: n.type,
      message: n.message,
      link: n.link,
      read: n.readAt !== null,
      createdAt: n.createdAt,
      actor: n.actor ? { id: n.actor.id, name: n.actor.name, avatarUrl: n.actor.avatarUrl } : null,
    }));
  }

  // ------------------------------------------------------- user notifications

  // Everything the user Notifications page needs (strictly user notification types only).
  async list(me: string) {
    const rows = await this.items.find({
      where: { userId: me, type: In([...USER_NOTIFICATION_TYPES]) },
      relations: { actor: true },
      order: { createdAt: 'DESC', id: 'DESC' },
      take: SHOW_LATEST,
    });
    return {
      unread: await this.unread(me),
      items: this.serialize(rows),
    };
  }

  unread(me: string) {
    return this.items.count({
      where: { userId: me, readAt: IsNull(), type: In([...USER_NOTIFICATION_TYPES]) },
    });
  }

  async markRead(me: string, id: string) {
    const n = await this.mine(me, id);
    if (n.readAt === null) await this.items.update(n.id, { readAt: new Date() });
    return { id: n.id, read: true };
  }

  async markAllRead(me: string) {
    const r = await this.items.update(
      { userId: me, readAt: IsNull(), type: In([...USER_NOTIFICATION_TYPES]) },
      { readAt: new Date() },
    );
    return { marked: r.affected ?? 0 };
  }

  async remove(me: string, id: string) {
    const n = await this.mine(me, id);
    await this.items.delete(n.id);
    return { id: n.id, deleted: true };
  }

  async clearRead(me: string) {
    const r = await this.items.delete({
      userId: me,
      readAt: Not(IsNull()),
      type: In([...USER_NOTIFICATION_TYPES]),
    });
    return { deleted: r.affected ?? 0 };
  }

  private async mine(me: string, id: string) {
    const n = await this.items.findOneBy({ id, userId: me, type: In([...USER_NOTIFICATION_TYPES]) });
    if (!n) throw new NotFoundException('Notification not found');
    return n;
  }

  // ------------------------------------------------------ admin notifications

  // Everything the Admin Notification Bell & Page need (strictly admin notification types only).
  async listAdmin(me: string) {
    const rows = await this.adminItems.find({
      where: { userId: me, type: In([...ADMIN_NOTIFICATION_TYPES]) },
      relations: { actor: true },
      order: { createdAt: 'DESC', id: 'DESC' },
      take: SHOW_LATEST,
    });
    return {
      unread: await this.unreadAdmin(me),
      items: this.serialize(rows),
    };
  }

  unreadAdmin(me: string) {
    return this.adminItems.count({
      where: { userId: me, readAt: IsNull(), type: In([...ADMIN_NOTIFICATION_TYPES]) },
    });
  }

  async markAdminRead(me: string, id: string) {
    const n = await this.mineAdmin(me, id);
    if (n.readAt === null) await this.adminItems.update(n.id, { readAt: new Date() });
    return { id: n.id, read: true };
  }

  async markAllAdminRead(me: string) {
    const r = await this.adminItems.update(
      { userId: me, readAt: IsNull(), type: In([...ADMIN_NOTIFICATION_TYPES]) },
      { readAt: new Date() },
    );
    return { marked: r.affected ?? 0 };
  }

  async removeAdmin(me: string, id: string) {
    const n = await this.mineAdmin(me, id);
    await this.adminItems.delete(n.id);
    return { id: n.id, deleted: true };
  }

  async clearAdminRead(me: string) {
    const r = await this.adminItems.delete({
      userId: me,
      readAt: Not(IsNull()),
      type: In([...ADMIN_NOTIFICATION_TYPES]),
    });
    return { deleted: r.affected ?? 0 };
  }

  private async mineAdmin(me: string, id: string) {
    const n = await this.adminItems.findOneBy({ id, userId: me, type: In([...ADMIN_NOTIFICATION_TYPES]) });
    if (!n) throw new NotFoundException('Notification not found');
    return n;
  }
}
