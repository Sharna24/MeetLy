import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from '../models/user.entity';
import { Report } from '../models/report.entity';
import { AdminController } from '../controllers/admin.controller';
import { AdminService } from '../services/admin.service';
import { AdminTasksModule } from './admin-tasks.module';
import { BlockReviewsModule } from './block-reviews.module';

@Module({
  imports: [TypeOrmModule.forFeature([User, Report]), AdminTasksModule, BlockReviewsModule],
  controllers: [AdminController],
  providers: [AdminService],
})
export class AdminModule {}