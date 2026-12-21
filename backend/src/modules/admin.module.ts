import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from '../../../models/entities/user.entity';
import { Report } from '../../../models/entities/report.entity';
import { Warning } from '../../../models/entities/warning.entity';
import { AdminAuditLog } from '../../../models/entities/admin-audit-log.entity';
import { AdminController } from '../../../controllers/api/admin.controller';
import { AdminService } from '../../../controllers/services/admin.service';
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
