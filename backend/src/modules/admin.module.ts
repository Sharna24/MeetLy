import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from '../models/user.entity';
import { Report } from '../models/report.entity';
import { Warning } from '../models/warning.entity';
import { AdminAuditLog } from '../models/admin-audit-log.entity';
import { AdminController } from '../controllers/admin.controller';
import { AdminService } from '../services/admin.service';
import { AdminTasksModule } from './admin-tasks.module';
import { BlockReviewsModule } from './block-reviews.module';
import { NotificationsModule } from './notifications.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([User, Report, Warning, AdminAuditLog]),
    AdminTasksModule,
    BlockReviewsModule,
    NotificationsModule,
  ],
  controllers: [AdminController],
  providers: [AdminService],
})
export class AdminModule {}
