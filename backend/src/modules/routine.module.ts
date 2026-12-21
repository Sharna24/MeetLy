import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { RoutineController } from '../controllers/routine.controller';
import { FacultyProfile } from '../models/faculty-profile.entity';
import { FacultyScheduleEntry } from '../models/faculty-schedule-entry.entity';
import { RoutineEntry } from '../models/routine-entry.entity';
import { User } from '../models/user.entity';
import { FreeTimeService } from '../services/free-time.service';
import { RoutineService } from '../services/routine.service';
import { ScheduleImportService } from '../services/schedule-import.service';
import { VisibilityModule } from './visibility.module';

@Module({
  // VisibilityModule: "may this friend see my routine?" (R4)
  imports: [TypeOrmModule.forFeature([RoutineEntry, User, FacultyProfile, FacultyScheduleEntry]), VisibilityModule],
  controllers: [RoutineController],
  providers: [RoutineService, FreeTimeService, ScheduleImportService],
  exports: [RoutineService, FreeTimeService], // other features (friends, who's free) will reuse these
})
export class RoutineModule {}
