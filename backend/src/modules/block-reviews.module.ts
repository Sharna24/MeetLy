import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AdminAuditLog } from '../../../models/entities/admin-audit-log.entity';
import { BlockReviewRequest } from '../../../models/entities/block-review-request.entity';
import { Report } from '../../../models/entities/report.entity';
import { User } from '../../../models/entities/user.entity';
import { AdminBlockReviewsController, BlockReviewsController } from '../../../controllers/api/block-reviews.controller';
import { BlockReviewsService } from '../../../controllers/services/block-reviews.service';
import { AdminTasksModule } from './admin-tasks.module';

@Module({
  imports: [TypeOrmModule.forFeature([BlockReviewRequest, User, Report, AdminAuditLog]), AdminTasksModule],
  controllers: [BlockReviewsController, AdminBlockReviewsController],
  providers: [BlockReviewsService],
  exports: [BlockReviewsService],
})
export class BlockReviewsModule {}
