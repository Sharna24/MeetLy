import { api } from './api';
import { getFriends } from './friendsApi';
import {
  Building, CheckInInput, FriendCheckIn, FriendRow, IncomingAlert, MyLocation, MySosAlert, PublicUser,
} from '../types/safety';

// ----- location (F13) -----
export const getBuildings = () => api.get<Building[]>('/location/buildings').then((r) => r.data);
export const getMyLocation = () => api.get<MyLocation>('/location/me').then((r) => r.data);
export const saveCheckIn = (body: CheckInInput) => api.put<MyLocation>('/location/me', body).then((r) => r.data);
export const stopSharing = () => api.delete('/location/me');
export const getFriendLocations = () => api.get<FriendCheckIn[]>('/location/friends').then((r) => r.data);

// ----- trusted friends and SOS (F14) -----
// GET /friends sends { friends, incoming, outgoing }. Only the accepted friends can be chosen here.
export const listFriends = (): Promise<FriendRow[]> => getFriends().then((r) => r.friends);
export const listTrusted = () => api.get<PublicUser[]>('/sos/trusted').then((r) => r.data);
export const addTrusted = (userId: string) => api.post<PublicUser[]>('/sos/trusted', { userId }).then((r) => r.data);
export const removeTrusted = (userId: string) => api.delete(`/sos/trusted/${userId}`);
export const savePhone = (phone: string) => api.put<{ phone: string }>('/sos/phone', { phone }).then((r) => r.data);

type Coords = { latitude?: number; longitude?: number; accuracy?: number };
export const getMyAlert = () => api.get<MySosAlert>('/sos/alerts/active').then((r) => r.data);
export const triggerSos = (body: Coords) => api.post<MySosAlert>('/sos/alerts', body).then((r) => r.data);
export const sendSosLocation = (body: Required<Pick<Coords, 'latitude' | 'longitude'>> & { accuracy?: number }) =>
  api.put('/sos/alerts/active/location', body);
export const markSafe = () => api.post('/sos/alerts/active/safe');
export const getIncomingAlerts = () => api.get<IncomingAlert[]>('/sos/alerts/incoming').then((r) => r.data);
export const respondToAlert = (id: string) => api.post(`/sos/alerts/${id}/respond`);