import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Notice } from '../../../models/entities/notice.entity';
import { User } from '../../../models/entities/user.entity';
import { AdminNoticesController, NoticesController } from '../../../controllers/api/notices.controller';
import { NoticesService } from '../../../controllers/services/notices.service';

@Module({
  imports: [TypeOrmModule.forFeature([Notice, User])],
  controllers: [NoticesController, AdminNoticesController],
  providers: [NoticesService],
})
export class NoticesModule {}
