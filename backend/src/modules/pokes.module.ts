import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PokesController } from '../../../controllers/api/pokes.controller';
import { Poke } from '../../../models/entities/poke.entity';
import { PokesService } from '../../../controllers/services/pokes.service';
import { FriendsModule } from './friends.module';
import { RoutineModule } from './routine.module';
import { UsersModule } from './users.module';
import { VisibilityModule } from './visibility.module';

@Module({
  // FriendsModule gives us "are they friends?", RoutineModule gives us "when are they free?",
  // UsersModule tells us whether a friend has Ghost Mode on, VisibilityModule whether they share (R4).
  imports: [TypeOrmModule.forFeature([Poke]), FriendsModule, RoutineModule, UsersModule, VisibilityModule],
  controllers: [PokesController],
  providers: [PokesService],
  exports: [PokesService],
})
export class PokesModule {}
