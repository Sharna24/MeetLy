import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AdminTask } from '../models/admin-task.entity';
import { Report } from '../models/report.entity';
import { User } from '../models/user.entity';
import { AdminTasksController } from '../controllers/admin-tasks.controller';
import { AdminTasksScheduler } from '../services/admin-tasks.scheduler';
import { AdminTasksService } from '../services/admin-tasks.service';
import { NotificationsModule } from './notifications.module';

@Module({
  imports: [TypeOrmModule.forFeature([AdminTask, User, Report]), NotificationsModule],
  controllers: [AdminTasksController],
  providers: [AdminTasksService, AdminTasksScheduler],
  exports: [AdminTasksService],
})
export class AdminTasksModule {}
