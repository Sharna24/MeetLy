import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AvailabilityController } from '../../../controllers/api/availability.controller';
import { Poke } from '../../../models/entities/poke.entity';
import { User } from '../../../models/entities/user.entity';
import { AvailabilityService } from '../../../controllers/services/availability.service';
import { FriendsModule } from './friends.module';
import { RoutineModule } from './routine.module';

@Module({
  // FriendsModule: "who are my friends?"   RoutineModule: "what is their routine?"
  // (The R4 sharing rule itself is the plain routineAccess() function from VisibilityService.)
  imports: [TypeOrmModule.forFeature([Poke, User]), FriendsModule, RoutineModule],
  controllers: [AvailabilityController],
  providers: [AvailabilityService],
})
export class AvailabilityModule {}
