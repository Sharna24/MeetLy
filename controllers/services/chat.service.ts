import { BadRequestException, ForbiddenException, HttpException, HttpStatus, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, Repository } from 'typeorm';
import { PAGE_SIZE, RATE_LIMIT_COUNT, RATE_LIMIT_SECONDS } from '../../backend/src/config/chat.config';
import { Message } from '../../models/entities/message.entity';
import { MessageImage } from '../../models/entities/message-image.entity';
import { User } from '../../models/entities/user.entity';
import { FriendsService, PersonView, toPerson } from './friends.service';
import { ImageService } from './image.service';
import { NotificationsService } from './notifications.service';
import { RealtimeService } from './realtime.service';

// What a message looks like to the browser. (The browser works out "mine" by comparing senderId.)
export interface MessageView {
  id: string;
  senderId: string;
  receiverId: string;
  body: string;
  createdAt: Date;
  read: boolean;
  imageUrl: string | null; // /chat/messages/ID/image when the message has a picture
}
const toMessage = (m: Message): MessageView => ({
  id: m.id, senderId: m.senderId, receiverId: m.receiverId, body: m.body, createdAt: m.createdAt, read: m.readAt !== null,
  imageUrl: m.hasImage ? `/chat/messages/${m.id}/image` : null,
});

@Injectable()
export class ChatService {
  private readonly log = new Logger('Chat');

  constructor(
    @InjectRepository(Message) private readonly messages: Repository<Message>,
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(MessageImage) private readonly pictures: Repository<MessageImage>,
    private readonly images: ImageService,
    private readonly friends: FriendsService,
    private readonly realtime: RealtimeService,
    private readonly notifications: NotificationsService,
  ) {}

  // ---------- the list on the left ----------

  // My friends, with the last message and the number of unread messages for each one.
  async conversations(me: string) {
    const people = await this.activeFriends(me);
    if (people.length === 0) return [];
    const ids = people.map((p) => p.id);

    // The newest message of each conversation.
    const lastRows: Message[] = await this.messages.query(
      `SELECT DISTINCT ON (peer) id, "senderId", "receiverId", body, "hasImage", "readAt", "createdAt" FROM (
         SELECT *, CASE WHEN "senderId" = $1 THEN "receiverId" ELSE "senderId" END AS peer
         FROM messages WHERE "senderId" = $1 OR "receiverId" = $1) m
       ORDER BY peer, "createdAt" DESC, id DESC`,
      [me],
    );
    const last = new Map<string, Message>();
    for (const r of lastRows) last.set(r.senderId === me ? r.receiverId : r.senderId, r);

    // Unread messages, counted per sender.
    const unreadRows: { senderId: string; n: string }[] = await this.messages
      .createQueryBuilder('m')
      .select('m.senderId', 'senderId')
      .addSelect('COUNT(*)', 'n')
      .where('m.receiverId = :me AND m.readAt IS NULL AND m.senderId IN (:...ids)', { me, ids })
      .groupBy('m.senderId')
      .getRawMany();
    const unread = new Map(unreadRows.map((r) => [r.senderId, Number(r.n)]));

    return people
      .map((p) => {
        const m = last.get(p.id);
        return { friend: toPerson(p), lastMessage: m ? toMessage(m) : null, unread: unread.get(p.id) ?? 0 };
      })
      .sort((a, b) => {
        const ta = a.lastMessage ? new Date(a.lastMessage.createdAt).getTime() : -1;
        const tb = b.lastMessage ? new Date(b.lastMessage.createdAt).getTime() : -1;
        if (ta !== tb) return tb - ta; // newest conversation first, friends without messages last
        return (a.friend.name ?? a.friend.email).localeCompare(b.friend.name ?? b.friend.email);
      });
  }

  // The number on the menu badge: unread messages from my friends.
  async unread(me: string) {
    const ids = (await this.activeFriends(me)).map((p) => p.id);
    if (ids.length === 0) return 0;
    return this.messages.count({ where: { receiverId: me, readAt: IsNull(), senderId: In(ids) } });
  }

  // ---------- one conversation ----------

  // The newest messages (oldest first). Give `before` (a message id) to load older ones.
  async thread(me: string, friendId: string, before?: string) {
    const friend = await this.assertCanChat(me, friendId);

    const qb = this.messages
      .createQueryBuilder('m')
      .where('((m.senderId = :me AND m.receiverId = :f) OR (m.senderId = :f AND m.receiverId = :me))', { me, f: friendId })
      .orderBy('m.createdAt', 'DESC')
      .addOrderBy('m.id', 'DESC')
      .take(PAGE_SIZE + 1);

    if (before) {
      const cursor = await this.messages.findOneBy({ id: before });
      const inThisChat = cursor && [cursor.senderId, cursor.receiverId].sort().join() === [me, friendId].sort().join();
      if (!inThisChat) throw new BadRequestException('That message is not in this chat');
      qb.andWhere('(m.createdAt < :t OR (m.createdAt = :t AND m.id < :id))', { t: cursor.createdAt, id: cursor.id });
    }

    const rows = await qb.getMany();
    const hasMore = rows.length > PAGE_SIZE;
    return {
      friend: toPerson(friend),
      hasMore,
      messages: rows.slice(0, PAGE_SIZE).reverse().map(toMessage),
    };
  }

  async send(me: string, friendId: string, body: string | undefined, picture?: Buffer) {
    await this.assertCanChat(me, friendId);

    // Spam brake: at most RATE_LIMIT_COUNT messages in RATE_LIMIT_SECONDS.
    const recent = await this.messages
      .createQueryBuilder('m')
      .where('m.senderId = :me AND m.createdAt > now() - make_interval(secs => :s)', { me, s: RATE_LIMIT_SECONDS })
      .getCount();
    if (recent >= RATE_LIMIT_COUNT) {
      throw new HttpException('You are sending messages too fast. Please wait a few seconds.', HttpStatus.TOO_MANY_REQUESTS);
    }

    const text = (body ?? '').trim();
    if (!text && !picture) throw new BadRequestException('Write a message or add a picture');
    // The picture is cleaned first (no location, no camera data), so a bad file is refused before anything is saved.
    const clean = picture ? await this.images.clean(picture) : null;
    const saved = await this.messages.manager.transaction(async (db) => {
      const row = await db.save(db.create(Message, { senderId: me, receiverId: friendId, body: text, readAt: null, hasImage: clean !== null }));
      if (clean) await db.save(db.create(MessageImage, { messageId: row.id, image: clean }));
      return row;
    });
    const view = toMessage(saved);
    this.realtime.emitToUsers([me, friendId], 'chat:new', view); // both people (and all their tabs)

    // Keep an unread chat notification in the receiver's Notifications page (deduped per sender).
    try {
      const sender = await this.users.findOne({ where: { id: me }, select: ['id', 'name', 'email'] });
      const who = sender?.name || sender?.email || 'A friend';
      const snippet = text.length > 80 ? `${text.slice(0, 80)}…` : text;
      const msg = text ? `${who} sent you a message: "${snippet}"` : `${who} sent you a picture`;
      await this.notifications.notifyChatMessage({
        to: friendId,
        from: me,
        message: msg,
        link: `/chat?friend=${me}`,
      });
    } catch (e) {
      this.log.warn(`Could not send chat_message notification: ${(e as Error).message}`);
    }

    return view;
  }

  // I opened the conversation: everything my friend sent me is now "read" (they see "Seen").
  async markRead(me: string, friendId: string) {
    const r = await this.messages.update({ senderId: friendId, receiverId: me, readAt: IsNull() }, { readAt: new Date() });
    const marked = r.affected ?? 0;
    if (marked > 0) this.realtime.emitToUsers([me, friendId], 'chat:read', { readerId: me, friendId });
    try {
      await this.notifications.markChatRead(me, friendId);
    } catch (e) {
      this.log.warn(`Could not clear chat_message notification: ${(e as Error).message}`);
    }
    return { marked };
  }

  // Unsend: I can delete my own message, for both people.
  async remove(me: string, id: string) {
    const m = await this.messages.findOneBy({ id, senderId: me });
    if (!m) throw new NotFoundException('Message not found');
    await this.messages.delete(m.id);
    this.realtime.emitToUsers([me, m.receiverId], 'chat:deleted', { id: m.id, senderId: me, receiverId: m.receiverId });
    return { id: m.id, deleted: true };
  }

  // The picture of one message. Only the two people in the conversation get it.
  async image(me: string, id: string): Promise<Buffer> {
    const m = await this.messages.findOneBy({ id });
    if (!m || !m.hasImage || (m.senderId !== me && m.receiverId !== me)) throw new NotFoundException('Picture not found');
    await this.assertCanChat(me, m.senderId === me ? m.receiverId : m.senderId); // an ex-friend or blocked person loses access at once
    const row = await this.pictures.findOneBy({ messageId: id });
    if (!row) throw new NotFoundException('Picture not found');
    return row.image;
  }

  // ---------- helpers ----------

  // My friends whose accounts are not blocked.
  private async activeFriends(me: string): Promise<User[]> {
    const ids = await this.friends.friendIds(me);
    if (ids.length === 0) return [];
    return (await this.users.find({ where: { id: In(ids) } })).filter((u) => u.status !== 'blocked');
  }

  // Chatting is only for friends (and never with yourself). Returns the friend.
  private async assertCanChat(me: string, friendId: string): Promise<User> {
    if (friendId === me) throw new BadRequestException('You cannot chat with yourself');
    if (!(await this.friends.areFriends(me, friendId))) {
      // A block in either direction hides the conversation and stops new messages.
      if (await this.friends.areBlocked(me, friendId)) throw new ForbiddenException('You cannot message this user because of a block');
      throw new ForbiddenException('You can only message your friends');
    }
    const friend = await this.users.findOneBy({ id: friendId });
    if (!friend || friend.status === 'blocked') throw new ForbiddenException('You can only message your friends');
    return friend;
  }
}

export type { PersonView };