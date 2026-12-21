import { Injectable } from '@nestjs/common';
import { Server } from 'socket.io';

// The "loudspeaker". The chat gateway gives it the Socket.IO server when the app starts, and any
// service can then push an event to a person: realtime.emitToUsers([id], 'chat:new', {...}).
// Every logged-in browser tab sits in a private room called "user:<their id>".
@Injectable()
export class RealtimeService {
  private server: Server | null = null;

  attach(server: Server) {
    this.server = server;
  }

  emitToUsers(userIds: string[], event: string, payload: unknown) {
    if (!this.server) return; // nobody is connected (for example in some tests)
    for (const id of new Set(userIds)) this.server.to(`user:${id}`).emit(event, payload);
  }
}
