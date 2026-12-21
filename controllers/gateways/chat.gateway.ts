import { Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { OnGatewayConnection, OnGatewayInit, WebSocketGateway } from '@nestjs/websockets';
import { DataSource } from 'typeorm';
import { Server, Socket } from 'socket.io';
import { User } from '../../models/entities/user.entity';
import { RealtimeService } from '../services/realtime.service';

// Reads one cookie out of the "Cookie: a=1; token=xyz" header text.
function readCookie(header: string | undefined, name: string): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) {
      try { return decodeURIComponent(part.slice(i + 1).trim()); } catch { return undefined; }
    }
  }
  return undefined;
}

// GATEWAY: the real-time door. The browser opens one connection after login. We check the same
// login cookie as the normal API, then put the connection in the person's private room.
// The browser never sends chat messages through here (the normal API validates them);
// this door only PUSHES events out: new message, message read, message deleted.
@WebSocketGateway()
export class ChatGateway implements OnGatewayInit, OnGatewayConnection {
  private readonly log = new Logger('Chat');

  constructor(
    private readonly jwt: JwtService,
    private readonly dataSource: DataSource,
    private readonly realtime: RealtimeService,
  ) {}

  afterInit(server: Server) {
    this.realtime.attach(server);
  }

  async handleConnection(client: Socket) {
    try {
      // Only our own website may open the door (stops other websites from using your login cookie).
      const allowed = process.env.CLIENT_URL?.replace(/\/$/, '');
      const origin = client.handshake.headers.origin?.replace(/\/$/, '');
      if (allowed && origin && origin !== allowed) throw new Error('wrong origin');

      const token = readCookie(client.handshake.headers.cookie, 'token');
      if (!token) throw new Error('not logged in');
      const payload = await this.jwt.verifyAsync<{ sub: string }>(token);
      const user = await this.dataSource.getRepository(User).findOne({ where: { id: payload.sub }, select: ['id', 'status'] });
      if (!user || user.status === 'blocked') throw new Error('not allowed');

      client.data.userId = user.id;
      await client.join(`user:${user.id}`);
      client.emit('ready', { userId: user.id });
    } catch (e) {
      this.log.debug(`Connection refused: ${(e as Error).message}`);
      client.disconnect(true);
    }
  }
}
