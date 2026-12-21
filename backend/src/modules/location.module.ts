import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { LocationController } from '../../../controllers/api/location.controller';
import { CheckIn } from '../../../models/entities/check-in.entity';
import { Friendship } from '../../../models/entities/friendship.entity';
import { User } from '../../../models/entities/user.entity';
import { LocationService } from '../../../controllers/services/location.service';
import { LocationVisibilityService } from '../../../controllers/services/visibility.service';

@Module({
  imports: [TypeOrmModule.forFeature([CheckIn, Friendship, User])],
  controllers: [LocationController],
  providers: [LocationService, LocationVisibilityService],
  exports: [LocationVisibilityService],
})
export class LocationModule {}