import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UsersController } from '../controllers/users.controller';
import { User } from '../models/user.entity';
import { UsersService } from '../services/users.service';
import { VisibilityModule } from './visibility.module';

@Module({
  imports: [TypeOrmModule.forFeature([User]), VisibilityModule],
  controllers: [UsersController],
  providers: [UsersService],
  exports: [UsersService],
})
export class UsersModule {}
