import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UsersController } from '../../../controllers/api/users.controller';
import { User } from '../../../models/entities/user.entity';
import { UsersService } from '../../../controllers/services/users.service';
import { VisibilityModule } from './visibility.module';

@Module({
  imports: [TypeOrmModule.forFeature([User]), VisibilityModule],
  controllers: [UsersController],
  providers: [UsersService],
  exports: [UsersService],
})
export class UsersModule {}
