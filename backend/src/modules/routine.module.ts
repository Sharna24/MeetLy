import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { RoutineController } from '../../../controllers/api/routine.controller';
import { FacultyProfile } from '../../../models/entities/faculty-profile.entity';
import { FacultyScheduleEntry } from '../../../models/entities/faculty-schedule-entry.entity';
import { RoutineEntry } from '../../../models/entities/routine-entry.entity';
import { User } from '../../../models/entities/user.entity';
import { FreeTimeService } from '../../../controllers/services/free-time.service';
import { RoutineService } from '../../../controllers/services/routine.service';
import { ScheduleImportService } from '../../../controllers/services/schedule-import.service';
import { VisibilityModule } from './visibility.module';

@Module({
  // VisibilityModule: "may this friend see my routine?" (R4)
  imports: [TypeOrmModule.forFeature([RoutineEntry, User, FacultyProfile, FacultyScheduleEntry]), VisibilityModule],
  controllers: [RoutineController],
  providers: [RoutineService, FreeTimeService, ScheduleImportService],
  exports: [RoutineService, FreeTimeService], // other features (friends, who's free) will reuse these
})
export class RoutineModule {}
