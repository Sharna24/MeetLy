import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ChatController } from '../controllers/chat.controller';
import { ChatGateway } from '../gateways/chat.gateway';
import { Message } from '../models/message.entity';
import { User } from '../models/user.entity';
import { ChatService } from '../services/chat.service';
import { RealtimeService } from '../services/realtime.service';
import { FriendsModule } from './friends.module';

@Module({
  // FriendsModule answers "are these two people friends?"
  imports: [TypeOrmModule.forFeature([Message, User]), FriendsModule],
  controllers: [ChatController],
  providers: [ChatService, RealtimeService, ChatGateway],
})
export class ChatModule {}
