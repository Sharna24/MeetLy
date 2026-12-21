import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { GroupsController } from '../../../controllers/api/groups.controller';
import { ChatGroup } from '../../../models/entities/chat-group.entity';
import { ChatGroupMember } from '../../../models/entities/chat-group-member.entity';
import { GroupMessage } from '../../../models/entities/group-message.entity';
import { User } from '../../../models/entities/user.entity';
import { GroupsService } from '../../../controllers/services/groups.service';
import { FriendsModule } from './friends.module';

// F18 group chat. FriendsModule answers "who are my friends?" and "who is blocked?".
// The live pushes use the shared RealtimeService (RealtimeModule is global).
@Module({
  imports: [TypeOrmModule.forFeature([ChatGroup, ChatGroupMember, GroupMessage, User]), FriendsModule],
  controllers: [GroupsController],
  providers: [GroupsService],
})
export class GroupsModule {}
