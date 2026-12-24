import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { SosLocationDto, TriggerSosDto } from '../dtos/sos.dto';
import { SosAlert } from '../models/sos-alert.entity';
import { SosResponse } from '../models/sos-response.entity';
import { TrustedContact } from '../models/trusted-contact.entity';
import { User } from '../models/user.entity';
import { describe, NotificationsService } from './notifications.service';
import { LocationVisibilityService } from './visibility.service';

const MAX_TRUSTED = 5;

const publicUser = (u: User) => ({
  id: u.id,
  name: u.name,
  avatarUrl: u.avatarUrl,
  department: u.department,
});

@Injectable()
export class SosService {
  private readonly log = new Logger('SOS');

  constructor(
    @InjectRepository(TrustedContact) private readonly trusted: Repository<TrustedContact>,
    @InjectRepository(SosAlert) private readonly alerts: Repository<SosAlert>,
    @InjectRepository(SosResponse) private readonly responses: Repository<SosResponse>,
    @InjectRepository(User) private readonly users: Repository<User>,
    private readonly visibility: LocationVisibilityService,
    private readonly notifications: NotificationsService,
  ) {}

  // ---------- trusted friends ----------

  /** Trusted friends of `ownerId` who are still accepted friends. */
  private async activeTrustedIds(ownerId: string): Promise<string[]> {
    const [rows, friends] = await Promise.all([
      this.trusted.find({ where: { userId: ownerId } }),
      this.visibility.friendIds(ownerId),
    ]);
    return rows.map((r) => r.trustedUserId).filter((id) => friends.includes(id));
  }

  async listTrusted(meId: string) {
    const [rows, friends] = await Promise.all([
      this.trusted.find({ where: { userId: meId }, relations: { trustedUser: true } }),
      this.visibility.friendIds(meId),
    ]);
    return rows.filter((r) => friends.includes(r.trustedUserId)).map((r) => publicUser(r.trustedUser));
  }

  async addTrusted(meId: string, userId: string) {
    if (meId === userId) throw new BadRequestException('You cannot add yourself');
    const friends = await this.visibility.friendIds(meId);
    if (!friends.includes(userId)) throw new BadRequestException('You can only add friends as trusted friends');

    const already = await this.trusted.findOneBy({ userId: meId, trustedUserId: userId });
    if (!already) {
      if ((await this.trusted.countBy({ userId: meId })) >= MAX_TRUSTED) {
        throw new BadRequestException(`You can have at most ${MAX_TRUSTED} trusted friends`);
      }
      await this.trusted.save(this.trusted.create({ userId: meId, trustedUserId: userId }));
    }
    return this.listTrusted(meId);
  }

  async removeTrusted(meId: string, userId: string) {
    await this.trusted.delete({ userId: meId, trustedUserId: userId });
  }

  async setPhone(meId: string, phone: string) {
    await this.users.update(meId, { phone });
    return { phone };
  }

  // ---------- my alert ----------

  async trigger(meId: string, dto: TriggerSosDto) {
    if ((dto.latitude != null) !== (dto.longitude != null)) {
      throw new BadRequestException('Send both latitude and longitude, or neither');
    }

    // A second tap while an alert is active just returns the existing alert.
    if (!(await this.alerts.existsBy({ userId: meId, status: 'active' }))) {
      const trustedIds = await this.activeTrustedIds(meId);
      if (trustedIds.length === 0) {
        throw new BadRequestException('Add at least one trusted friend before sending an alert');
      }
      const now = new Date();
      const hasLocation = dto.latitude != null;
      try {
        await this.alerts.insert({
          userId: meId,
          status: 'active',
          latitude: dto.latitude ?? null,
          longitude: dto.longitude ?? null,
          accuracy: dto.accuracy ?? null,
          startedAt: now,
          locationUpdatedAt: hasLocation ? now : null,
        });
        await this.notifyTrusted(meId, trustedIds);
      } catch (e) {
        // 23505 = unique violation: two taps at once, the first one wins.
        if ((e as { code?: string }).code !== '23505') throw e;
      }
    }
    return this.mine(meId);
  }

  /** Reaches trusted friends on any page (menu number and Notifications). A problem here never stops the alert. */
  private async notifyTrusted(meId: string, trustedIds: string[]) {
    try {
      const me = await this.users.findOneBy({ id: meId });
      const { message, link } = describe('sos_alert', me?.name || me?.email || 'A friend');
      await this.notifications.notify({ to: trustedIds, type: 'sos_alert', message, link, actorId: meId });
    } catch (e) {
      this.log.warn(`Could not send the SOS notifications: ${(e as Error).message}`);
    }
  }

  async mine(meId: string) {
    const a = await this.alerts.findOneBy({ userId: meId, status: 'active' });
    if (!a) return { alert: null };

    const replies = await this.responses.find({
      where: { alertId: a.id },
      relations: { responder: true },
      order: { createdAt: 'ASC' },
    });
    return {
      alert: {
        id: a.id,
        startedAt: a.startedAt,
        latitude: a.latitude,
        longitude: a.longitude,
        accuracy: a.accuracy,
        locationUpdatedAt: a.locationUpdatedAt,
        responders: replies.map((r) => ({ user: publicUser(r.responder), respondedAt: r.createdAt })),
      },
    };
  }

  async updateLocation(meId: string, dto: SosLocationDto) {
    const res = await this.alerts.update(
      { userId: meId, status: 'active' },
      {
        latitude: dto.latitude,
        longitude: dto.longitude,
        accuracy: dto.accuracy ?? null,
        locationUpdatedAt: new Date(),
      },
    );
    if (!res.affected) throw new NotFoundException('No active alert');
  }

  /** Safe to call twice. Erases the coordinates. */
  async markSafe(meId: string) {
    await this.alerts.update(
      { userId: meId, status: 'active' },
      { status: 'safe', resolvedAt: new Date(), latitude: null, longitude: null, accuracy: null },
    );
  }

  // ---------- alerts sent to me ----------

  async incoming(meId: string) {
    const [rows, friends] = await Promise.all([
      this.trusted.find({ where: { trustedUserId: meId } }),
      this.visibility.friendIds(meId),
    ]);
    const ownerIds = rows.map((r) => r.userId).filter((id) => friends.includes(id));
    if (ownerIds.length === 0) return [];

    const alerts = await this.alerts.find({
      where: { userId: In(ownerIds), status: 'active' },
      relations: { user: true },
      order: { startedAt: 'DESC' },
    });
    if (alerts.length === 0) return [];

    const replies = await this.responses.find({
      where: { alertId: In(alerts.map((a) => a.id)) },
      relations: { responder: true },
    });

    return alerts.map((a) => {
      const forThis = replies.filter((r) => r.alertId === a.id);
      return {
        id: a.id,
        user: { ...publicUser(a.user), phone: a.user.phone }, // phone is shown only here
        startedAt: a.startedAt,
        latitude: a.latitude,
        longitude: a.longitude,
        accuracy: a.accuracy,
        locationUpdatedAt: a.locationUpdatedAt,
        iAmOnMyWay: forThis.some((r) => r.responderId === meId),
        responders: forThis.map((r) => ({ id: r.responder.id, name: r.responder.name })),
      };
    });
  }

  async respond(meId: string, alertId: string) {
    const alert = await this.alerts.findOneBy({ id: alertId, status: 'active' });
    // Same 404 whether the alert doesn't exist or isn't addressed to this user.
    if (!alert || !(await this.activeTrustedIds(alert.userId)).includes(meId)) {
      throw new NotFoundException('Alert not found or already resolved');
    }
    await this.responses.upsert({ alertId, responderId: meId }, ['alertId', 'responderId']);
    return { iAmOnMyWay: true };
  }
}