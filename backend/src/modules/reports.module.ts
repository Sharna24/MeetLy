import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Report } from '../models/report.entity';
import { User } from '../models/user.entity';
import { ReportsController } from '../controllers/reports.controller';
import { ReportsService } from '../services/reports.service';
import { AdminTasksModule } from './admin-tasks.module';

@Module({
  imports: [TypeOrmModule.forFeature([Report, User]), AdminTasksModule],
  controllers: [ReportsController],
  providers: [ReportsService],
})
export class ReportsModule {}
