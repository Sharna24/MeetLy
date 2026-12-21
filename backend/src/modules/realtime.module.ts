import { Global, Module } from '@nestjs/common';
import { RealtimeService } from '../../../controllers/services/realtime.service';

// One shared "loudspeaker" for the whole app. The chat gateway attaches the Socket.IO
// server to it once, and every module (notifications, tasks, ...) can push events.
@Global()
@Module({
  providers: [RealtimeService],
  exports: [RealtimeService],
})
export class RealtimeModule {}
