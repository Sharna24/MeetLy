import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AdminOtp } from '../models/admin-otp.entity';
import { AdminOtpService } from '../services/admin-otp.service';
import { MailService } from '../services/mail.service';
import { AuthController } from '../controllers/auth.controller';
import { AuthService } from '../services/auth.service';
import { GoogleVerifier } from '../services/google-verifier.service';
import { AdminTasksModule } from './admin-tasks.module';
import { BlockReviewsModule } from './block-reviews.module';
import { UsersModule } from './users.module';

@Module({
  imports: [UsersModule, AdminTasksModule, BlockReviewsModule, TypeOrmModule.forFeature([AdminOtp])],
  controllers: [AuthController],
  providers: [AuthService, GoogleVerifier, AdminOtpService, MailService],
})
export class AuthModule {}
