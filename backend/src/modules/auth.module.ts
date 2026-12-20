import { Module } from '@nestjs/common';
import { AuthController } from '../controllers/auth.controller';
import { AuthService } from '../services/auth.service';
import { GoogleVerifier } from '../services/google-verifier.service';
import { AdminTasksModule } from './admin-tasks.module';
import { BlockReviewsModule } from './block-reviews.module';
import { UsersModule } from './users.module';

@Module({
  imports: [UsersModule, AdminTasksModule, BlockReviewsModule],
  controllers: [AuthController],
  providers: [AuthService, GoogleVerifier],
})
export class AuthModule {}
