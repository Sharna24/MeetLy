import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AdminOtp } from '../../../models/entities/admin-otp.entity';
import { AdminOtpService } from '../../../controllers/services/admin-otp.service';
import { MailService } from '../../../controllers/services/mail.service';
import { AuthController } from '../../../controllers/api/auth.controller';
import { AuthService } from '../../../controllers/services/auth.service';
import { GoogleVerifier } from '../../../controllers/services/google-verifier.service';
import { AdminTasksModule } from './admin-tasks.module';
import { BlockReviewsModule } from './block-reviews.module';
import { UsersModule } from './users.module';

@Module({
  imports: [UsersModule, AdminTasksModule, BlockReviewsModule, TypeOrmModule.forFeature([AdminOtp])],
  controllers: [AuthController],
  providers: [AuthService, GoogleVerifier, AdminOtpService, MailService],
})
export class AuthModule {}
