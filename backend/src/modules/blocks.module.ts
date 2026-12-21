import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BlocksController } from '../../../controllers/api/blocks.controller';
import { Block } from '../../../models/entities/block.entity';
import { User } from '../../../models/entities/user.entity';
import { BlocksService } from '../../../controllers/services/blocks.service';

@Module({
  imports: [TypeOrmModule.forFeature([Block, User])],
  controllers: [BlocksController],
  providers: [BlocksService],
  exports: [BlocksService], // chat, pokes, friends, availability and feed all check blocks
})
export class BlocksModule {}
