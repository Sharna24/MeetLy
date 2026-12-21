import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { FriendsController } from '../../../controllers/api/friends.controller';
import { Friendship } from '../../../models/entities/friendship.entity';
import { User } from '../../../models/entities/user.entity';
import { FriendsService } from '../../../controllers/services/friends.service';
import { BlocksModule } from './blocks.module';

@Module({
  imports: [TypeOrmModule.forFeature([Friendship, User]), BlocksModule],
  controllers: [FriendsController],
  providers: [FriendsService],
  exports: [FriendsService], // pokes, chat... will ask "are these two friends?"
})
export class FriendsModule {}