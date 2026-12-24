import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { SosController } from '../controllers/sos.controller';
import { SosAlert } from '../models/sos-alert.entity';
import { SosResponse } from '../models/sos-response.entity';
import { TrustedContact } from '../models/trusted-contact.entity';
import { User } from '../models/user.entity';
import { SosService } from '../services/sos.service';
import { LocationModule } from './location.module'; // exports LocationVisibilityService
import { NotificationsModule } from './notifications.module';

@Module({
  imports: [TypeOrmModule.forFeature([TrustedContact, SosAlert, SosResponse, User]), LocationModule, NotificationsModule],
  controllers: [SosController],
  providers: [SosService],
})
export class SosModule {}