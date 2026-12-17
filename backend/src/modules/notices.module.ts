import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Notice } from '../models/notice.entity';
import { User } from '../models/user.entity';
import { AdminNoticesController, NoticesController } from '../controllers/notices.controller';
import { NoticesService } from '../services/notices.service';

@Module({
  imports: [TypeOrmModule.forFeature([Notice, User])],
  controllers: [NoticesController, AdminNoticesController],
  providers: [NoticesService],
})
export class NoticesModule {}
