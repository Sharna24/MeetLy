import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AdminReportsController } from '../controllers/admin-reports.controller';
import { ReportsController } from '../controllers/reports.controller';
import { AdminAuditLog } from '../models/admin-audit-log.entity';
import { Block } from '../models/block.entity';
import { Comment } from '../models/comment.entity';
import { Message } from '../models/message.entity';
import { Poke } from '../models/poke.entity';
import { Post } from '../models/post.entity';
import { Report } from '../models/report.entity';
import { ReportEvidence } from '../models/report-evidence.entity';
import { User } from '../models/user.entity';
import { Warning } from '../models/warning.entity';
import { AdminReportsService } from '../services/admin-reports.service';
import { EvidenceCleanupScheduler } from '../services/evidence-cleanup.scheduler';
import { EvidenceCleanupService } from '../services/evidence-cleanup.service';
import { ReportsService } from '../services/reports.service';
import { AdminTasksModule } from './admin-tasks.module';
import { FriendsModule } from './friends.module';
import { NotificationsModule } from './notifications.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Report,
      ReportEvidence,
      User,
      Message,
      Poke,
      Post,
      Comment,
      Warning,
      AdminAuditLog,
      Block,
    ]),
    AdminTasksModule,
    FriendsModule,
    NotificationsModule,
  ],
  controllers: [ReportsController, AdminReportsController],
  providers: [ReportsService, AdminReportsService, EvidenceCleanupService, EvidenceCleanupScheduler],
  exports: [ReportsService, AdminReportsService, EvidenceCleanupService],
})
export class ReportsModule {}
