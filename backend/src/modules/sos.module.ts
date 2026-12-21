import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { SosController } from '../../../controllers/api/sos.controller';
import { SosAlert } from '../../../models/entities/sos-alert.entity';
import { SosResponse } from '../../../models/entities/sos-response.entity';
import { TrustedContact } from '../../../models/entities/trusted-contact.entity';
import { User } from '../../../models/entities/user.entity';
import { SosService } from '../../../controllers/services/sos.service';
import { LocationModule } from './location.module'; // exports LocationVisibilityService

@Module({
  imports: [TypeOrmModule.forFeature([TrustedContact, SosAlert, SosResponse, User]), LocationModule],
  controllers: [SosController],
  providers: [SosService],
})
export class SosModule {}