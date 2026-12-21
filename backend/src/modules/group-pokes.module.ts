import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { GroupPokesController } from '../controllers/group-pokes.controller';
import { GroupPoke } from '../models/group-poke.entity';
import { GroupPokeInvitee } from '../models/group-poke-invitee.entity';
import { User } from '../models/user.entity';
import { GroupPokesService } from '../services/group-pokes.service';
import { FriendsModule } from './friends.module';
import { NotificationsModule } from './notifications.module';
import { RoutineModule } from './routine.module';
import { UsersModule } from './users.module';

// F18 group pokes. FriendsModule: "who are my friends?", RoutineModule: "am I in class then?",
// UsersModule: Ghost Mode, NotificationsModule: the alerts for the invited friends and the organizer.
@Module({
  imports: [TypeOrmModule.forFeature([GroupPoke, GroupPokeInvitee, User]), FriendsModule, RoutineModule, UsersModule, NotificationsModule],
  controllers: [GroupPokesController],
  providers: [GroupPokesService],
})
export class GroupPokesModule {}
