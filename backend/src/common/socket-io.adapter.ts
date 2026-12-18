import { INestApplicationContext } from '@nestjs/common';
import { IoAdapter } from '@nestjs/platform-socket.io';
import { ServerOptions } from 'socket.io';

// Lets the website (CLIENT_URL) open the real-time connection with the login cookie.
// It is the same rule as app.enableCors(...) in main.ts, but for Socket.IO.
export class SocketIoAdapter extends IoAdapter {
  constructor(app: INestApplicationContext, private readonly origin?: string) {
    super(app);
  }

  createIOServer(port: number, options?: ServerOptions) {
    return super.createIOServer(port, { ...options, cors: { origin: this.origin, credentials: true } });
  }
}
