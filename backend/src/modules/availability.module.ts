import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AvailabilityController } from '../controllers/availability.controller';
import { Poke } from '../models/poke.entity';
import { User } from '../models/user.entity';
import { AvailabilityService } from '../services/availability.service';
import { FriendsModule } from './friends.module';
import { RoutineModule } from './routine.module';

@Module({
  // FriendsModule: "who are my friends?"   RoutineModule: "what is their routine?"
  imports: [TypeOrmModule.forFeature([Poke, User]), FriendsModule, RoutineModule],
  controllers: [AvailabilityController],
  providers: [AvailabilityService],
})
export class AvailabilityModule {}
