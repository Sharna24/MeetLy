import { io, Socket } from 'socket.io-client';

// ONE live connection to the backend, shared by the whole app.
// The browser sends the login cookie with it, so the backend knows who you are.
let socket: Socket | null = null;

// VITE_API_URL is either a full address (on your computer: http://localhost:3000) or a path on
// this same website (live: "/api", which the hosting forwards to the backend). Socket.IO would
// read a bare "/api" as a namespace, not an address, so for a path we connect to this website and
// give the path instead. The forwarding passes normal HTTP but not WebSocket, so there we use
// HTTP long-polling, which still delivers messages and notifications in real time.
const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';

export function getSocket(): Socket {
  if (!socket) {
    socket = API_URL.startsWith('/')
      ? io({ path: `${API_URL.replace(/\/+$/, '')}/socket.io`, withCredentials: true, transports: ['polling'] })
      : io(API_URL, { withCredentials: true, transports: ['websocket', 'polling'] });
  }
  return socket;
}

// Called when you log out, so the old login stops receiving messages.
export function closeSocket() {
  socket?.close();
  socket = null;
}
