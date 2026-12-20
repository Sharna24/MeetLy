import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { FriendsController } from '../controllers/friends.controller';
import { Friendship } from '../models/friendship.entity';
import { User } from '../models/user.entity';
import { FriendsService } from '../services/friends.service';
import { BlocksModule } from './blocks.module';

@Module({
  imports: [TypeOrmModule.forFeature([Friendship, User]), BlocksModule],
  controllers: [FriendsController],
  providers: [FriendsService],
  exports: [FriendsService], // pokes, chat... will ask "are these two friends?"
})
export class FriendsModule {}