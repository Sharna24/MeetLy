import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BlocksController } from '../controllers/blocks.controller';
import { Block } from '../models/block.entity';
import { User } from '../models/user.entity';
import { BlocksService } from '../services/blocks.service';

@Module({
  imports: [TypeOrmModule.forFeature([Block, User])],
  controllers: [BlocksController],
  providers: [BlocksService],
  exports: [BlocksService], // chat, pokes, friends, availability and feed all check blocks
})
export class BlocksModule {}
