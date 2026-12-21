import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ChatController } from '../controllers/chat.controller';
import { ChatGateway } from '../gateways/chat.gateway';
import { Message } from '../models/message.entity';
import { MessageImage } from '../models/message-image.entity';
import { User } from '../models/user.entity';
import { ChatService } from '../services/chat.service';
import { ImageService } from '../services/image.service';
import { FriendsModule } from './friends.module';
import { NotificationsModule } from './notifications.module';

@Module({
  // FriendsModule answers "are these two people friends?"
  imports: [
    TypeOrmModule.forFeature([Message, MessageImage, User]),
    FriendsModule,
    NotificationsModule,
  ],
  controllers: [ChatController],
  providers: [ChatService, ChatGateway, ImageService],
})
export class ChatModule {}