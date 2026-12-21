import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from '../../../models/entities/user.entity';
import { VisibilityService } from '../../../controllers/services/visibility.service';
import { FriendsModule } from './friends.module';

// R4: "who may see whose routine". Used by users (settings), routine, availability and pokes.
@Module({
  imports: [TypeOrmModule.forFeature([User]), FriendsModule],
  providers: [VisibilityService],
  exports: [VisibilityService],
})
export class VisibilityModule {}
