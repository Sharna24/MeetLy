import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AdminReportsController } from '../../../controllers/api/admin-reports.controller';
import { ReportsController } from '../../../controllers/api/reports.controller';
import { AdminAuditLog } from '../../../models/entities/admin-audit-log.entity';
import { Block } from '../../../models/entities/block.entity';
import { Comment } from '../../../models/entities/comment.entity';
import { Message } from '../../../models/entities/message.entity';
import { Poke } from '../../../models/entities/poke.entity';
import { Post } from '../../../models/entities/post.entity';
import { Report } from '../../../models/entities/report.entity';
import { ReportEvidence } from '../../../models/entities/report-evidence.entity';
import { User } from '../../../models/entities/user.entity';
import { Warning } from '../../../models/entities/warning.entity';
import { AdminReportsService } from '../../../controllers/services/admin-reports.service';
import { EvidenceCleanupScheduler } from '../../../controllers/services/evidence-cleanup.scheduler';
import { EvidenceCleanupService } from '../../../controllers/services/evidence-cleanup.service';
import { ReportsService } from '../../../controllers/services/reports.service';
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
