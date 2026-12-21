export interface PublicUser {
  id: string;
  name: string | null;
  avatarUrl: string | null;
  department: string | null;
}

export interface Building { id: string; name: string }

export interface CheckInView {
  building: string;
  buildingName: string;
  room: string | null;
  checkedInAt: string;
  expiresAt: string;
}

export interface MyLocation { checkIn: CheckInView | null; hiddenByGhostMode?: boolean }
export interface FriendCheckIn extends CheckInView { user: PublicUser }
export interface CheckInInput { building: string; room?: string; durationMinutes: number }
export interface FriendRow { friendshipId: string; user: PublicUser }

export interface MySosAlert {
  alert: null | {
    id: string;
    startedAt: string;
    latitude: number | null;
    longitude: number | null;
    accuracy: number | null;
    locationUpdatedAt: string | null;
    responders: { user: PublicUser; respondedAt: string }[];
  };
}

export interface IncomingAlert {
  id: string;
  user: PublicUser & { phone: string | null };
  startedAt: string;
  latitude: number | null;
  longitude: number | null;
  accuracy: number | null;
  locationUpdatedAt: string | null;
  iAmOnMyWay: boolean;
  responders: { id: string; name: string | null }[];
}