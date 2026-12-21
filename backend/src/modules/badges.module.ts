import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AdminBadgesController, BadgesController } from '../../../controllers/api/badges.controller';
import { BadgeRequest } from '../../../models/entities/badge-request.entity';
import { User } from '../../../models/entities/user.entity';
import { BadgesService } from '../../../controllers/services/badges.service';
import { NotificationsModule } from './notifications.module';

@Module({
  imports: [TypeOrmModule.forFeature([BadgeRequest, User]), NotificationsModule],
  controllers: [BadgesController, AdminBadgesController],
  providers: [BadgesService],
  exports: [BadgesService],
})
export class BadgesModule {}
