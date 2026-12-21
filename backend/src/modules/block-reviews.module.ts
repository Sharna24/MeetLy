import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AdminAuditLog } from '../models/admin-audit-log.entity';
import { BlockReviewRequest } from '../models/block-review-request.entity';
import { Report } from '../models/report.entity';
import { User } from '../models/user.entity';
import { AdminBlockReviewsController, BlockReviewsController } from '../controllers/block-reviews.controller';
import { BlockReviewsService } from '../services/block-reviews.service';
import { AdminTasksModule } from './admin-tasks.module';

@Module({
  imports: [TypeOrmModule.forFeature([BlockReviewRequest, User, Report, AdminAuditLog]), AdminTasksModule],
  controllers: [BlockReviewsController, AdminBlockReviewsController],
  providers: [BlockReviewsService],
  exports: [BlockReviewsService],
})
export class BlockReviewsModule {}
