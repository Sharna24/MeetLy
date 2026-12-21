import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { AdminNotificationsController, NotificationsController } from '../controllers/notifications.controller';
import { AdminNotification } from '../models/admin-notification.entity';
import { Notification } from '../models/notification.entity';
import { FriendshipNotifier, PokeNotifier } from '../services/notification-events.subscriber';
import { NotificationsService } from '../services/notifications.service';

@Module({
  imports: [TypeOrmModule.forFeature([Notification, AdminNotification])],
  controllers: [NotificationsController, AdminNotificationsController],
  providers: [
    NotificationsService,
    // The two "watchers" that create alerts when friend requests and pokes change.
    { provide: FriendshipNotifier, inject: [DataSource], useFactory: (ds: DataSource) => new FriendshipNotifier(ds) },
    { provide: PokeNotifier, inject: [DataSource], useFactory: (ds: DataSource) => new PokeNotifier(ds) },
  ],
  exports: [NotificationsService],
})
export class NotificationsModule {}
