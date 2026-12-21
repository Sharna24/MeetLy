import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ChatController } from '../../../controllers/api/chat.controller';
import { ChatGateway } from '../../../controllers/gateways/chat.gateway';
import { Message } from '../../../models/entities/message.entity';
import { MessageImage } from '../../../models/entities/message-image.entity';
import { User } from '../../../models/entities/user.entity';
import { ChatService } from '../../../controllers/services/chat.service';
import { ImageService } from '../../../controllers/services/image.service';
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