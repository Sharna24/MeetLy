import { NotificationsModule } from './modules/notifications.module';
import { ChatModule } from './modules/chat.module';
import { AvailabilityModule } from './modules/availability.module';
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from './modules/auth.module';
import { UsersModule } from './modules/users.module';
import { RoutineModule } from './modules/routine.module';
import { FriendsModule } from './modules/friends.module'; 
import { PokesModule } from './modules/pokes.module';
import { AdminModule } from './modules/admin.module';
import { ReportsModule } from './modules/reports.module';
import { NoticesModule } from './modules/notices.module';
import { LocationModule } from './modules/location.module';
import { SosModule } from './modules/sos.module';
@Module({
  imports: [
    // Reads the .env file
    ConfigModule.forRoot({ isGlobal: true }),

    // Connects to PostgreSQL. In development, tables are created for you from the models.
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: 'postgres' as const,
        url: config.get<string>('DATABASE_URL'),
        autoLoadEntities: true,
        synchronize: config.get('NODE_ENV') !== 'production',
      }),
    }),

    // Signs and checks the login cookie. Global so any module's guard can use it.
    JwtModule.registerAsync({
      global: true,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.getOrThrow<string>('JWT_SECRET'),
        signOptions: { expiresIn: '7d' },
      }),
    }),

    UsersModule,
    AuthModule,
    RoutineModule,
    FriendsModule,
    PokesModule,
    AvailabilityModule,
    NotificationsModule,
    ChatModule,
    AdminModule,
    ReportsModule,
    NoticesModule,
    LocationModule,
    SosModule,
  ],
})
export class AppModule {}
