import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import { Notification } from './notification.entity';
import { NotificationPushDevice } from './push-device.entity';

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);
  constructor(
    @InjectRepository(Notification) private readonly repo: Repository<Notification>,
    @InjectRepository(NotificationPushDevice) private readonly devices: Repository<NotificationPushDevice>,
  ) {}

  async create(userId: number, type: string, title: string, message: string, relatedBookingId?: number) {
    const item = await this.repo.save(this.repo.create({ userId, type, title, message, relatedBookingId: relatedBookingId ?? null, readAt: null }));
    // Push delivery is deliberately fire-and-forget: notification persistence and
    // booking transactions must never wait on the external Expo service.
    void this.sendPush(userId, title, message, relatedBookingId);
    return item;
  }

  async registerDevice(userId: number, expoPushToken: string, deviceName?: string) {
    const token = expoPushToken.trim();
    let device = await this.devices.findOneBy({ expoPushToken: token });
    if (device) {
      device.userId = userId;
      device.deviceName = deviceName?.trim().slice(0, 120) || null;
    } else {
      device = this.devices.create({ userId, expoPushToken: token, deviceName: deviceName?.trim().slice(0, 120) || null });
    }
    return this.devices.save(device);
  }

  async unregisterDevice(userId: number, expoPushToken: string) {
    await this.devices.delete({ userId, expoPushToken: expoPushToken.trim() });
    return { success: true };
  }

  private async sendPush(userId: number, title: string, message: string, relatedBookingId?: number) {
    try {
      const devices = await this.devices.find({ where: { userId } });
      if (!devices.length) return;
      const payload = devices.map(device => ({
        to: device.expoPushToken,
        title: title.slice(0, 160),
        body: message.slice(0, 1000),
        sound: 'default',
        priority: 'high',
        data: relatedBookingId ? { bookingId: relatedBookingId } : {},
      }));
      const response = await fetch('https://exp.host/--/api/v2/push/send', {
        method: 'POST',
        headers: { Accept: 'application/json', 'Accept-Encoding': 'gzip, deflate', 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!response.ok) {
        this.logger.warn('Expo push gateway returned HTTP ' + response.status);
        return;
      }
      const result = await response.json() as { data?: Array<{ status?: string; details?: { error?: string } }> };
      for (let i = 0; i < (result.data?.length ?? 0); i++) {
        if (result.data?.[i]?.details?.error === 'DeviceNotRegistered') {
          await this.devices.delete({ expoPushToken: devices[i].expoPushToken });
        }
      }
    } catch {
      this.logger.warn('Expo push delivery failed; the in-app notification remains available.');
    }
  }

  listMine(userId: number) {
    return this.repo.find({ where: { userId }, order: { createdAt: 'DESC' }, take: 100 });
  }

  unreadCount(userId: number) {
    return this.repo.count({ where: { userId, readAt: IsNull() } });
  }

  async markRead(userId: number, id: number) {
    const item = await this.repo.findOne({ where: { id, userId } });
    if (!item) throw new NotFoundException('Không tìm thấy thông báo');
    if (!item.readAt) { item.readAt = new Date(); await this.repo.save(item); }
    return item;
  }

  async markAllRead(userId: number) {
    await this.repo.createQueryBuilder().update(Notification).set({ readAt: new Date() })
      .where('userId = :userId AND readAt IS NULL', { userId }).execute();
    return { success: true };
  }
}
