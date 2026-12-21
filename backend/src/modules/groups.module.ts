import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { GroupsController } from '../controllers/groups.controller';
import { ChatGroup } from '../models/chat-group.entity';
import { ChatGroupMember } from '../models/chat-group-member.entity';
import { GroupMessage } from '../models/group-message.entity';
import { User } from '../models/user.entity';
import { GroupsService } from '../services/groups.service';
import { FriendsModule } from './friends.module';

// F18 group chat. FriendsModule answers "who are my friends?" and "who is blocked?".
// The live pushes use the shared RealtimeService (RealtimeModule is global).
@Module({
  imports: [TypeOrmModule.forFeature([ChatGroup, ChatGroupMember, GroupMessage, User]), FriendsModule],
  controllers: [GroupsController],
  providers: [GroupsService],
})
export class GroupsModule {}
