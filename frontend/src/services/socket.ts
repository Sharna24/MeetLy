import { io, Socket } from 'socket.io-client';

// ONE live connection to the backend, shared by the whole app.
// The browser sends the login cookie with it, so the backend knows who you are.
let socket: Socket | null = null;

export function getSocket(): Socket {
  if (!socket) {
    socket = io(import.meta.env.VITE_API_URL ?? 'http://localhost:3000', {
      withCredentials: true,
      transports: ['websocket', 'polling'],
    });
  }
  return socket;
}

// Called when you log out, so the old login stops receiving messages.
export function closeSocket() {
  socket?.close();
  socket = null;
}
