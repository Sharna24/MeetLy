import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AdminTask } from '../../../models/entities/admin-task.entity';
import { Report } from '../../../models/entities/report.entity';
import { User } from '../../../models/entities/user.entity';
import { AdminTasksController } from '../../../controllers/api/admin-tasks.controller';
import { AdminTasksScheduler } from '../../../controllers/services/admin-tasks.scheduler';
import { AdminTasksService } from '../../../controllers/services/admin-tasks.service';
import { NotificationsModule } from './notifications.module';

@Module({
  imports: [TypeOrmModule.forFeature([AdminTask, User, Report]), NotificationsModule],
  controllers: [AdminTasksController],
  providers: [AdminTasksService, AdminTasksScheduler],
  exports: [AdminTasksService],
})
export class AdminTasksModule {}
