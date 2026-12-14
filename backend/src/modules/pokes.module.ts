import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PokesController } from '../controllers/pokes.controller';
import { Poke } from '../models/poke.entity';
import { PokesService } from '../services/pokes.service';
import { FriendsModule } from './friends.module';
import { RoutineModule } from './routine.module';

@Module({
  // FriendsModule gives us "are they friends?", RoutineModule gives us "when are they free?"
  imports: [TypeOrmModule.forFeature([Poke]), FriendsModule, RoutineModule],
  controllers: [PokesController],
  providers: [PokesService],
  exports: [PokesService],
})
export class PokesModule {}
