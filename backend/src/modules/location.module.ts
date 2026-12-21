import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { LocationController } from '../controllers/location.controller';
import { CheckIn } from '../models/check-in.entity';
import { Friendship } from '../models/friendship.entity';
import { User } from '../models/user.entity';
import { LocationService } from '../services/location.service';
import { LocationVisibilityService } from '../services/visibility.service';

@Module({
  imports: [TypeOrmModule.forFeature([CheckIn, Friendship, User])],
  controllers: [LocationController],
  providers: [LocationService, LocationVisibilityService],
  exports: [LocationVisibilityService],
})
export class LocationModule {}