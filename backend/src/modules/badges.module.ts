import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AdminBadgesController, BadgesController } from '../controllers/badges.controller';
import { BadgeRequest } from '../models/badge-request.entity';
import { User } from '../models/user.entity';
import { BadgesService } from '../services/badges.service';
import { NotificationsModule } from './notifications.module';

@Module({
  imports: [TypeOrmModule.forFeature([BadgeRequest, User]), NotificationsModule],
  controllers: [BadgesController, AdminBadgesController],
  providers: [BadgesService],
  exports: [BadgesService],
})
export class BadgesModule {}
