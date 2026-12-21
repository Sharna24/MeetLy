import { api } from './api';

// A chat picture is behind the login, so it is fetched with the cookie and shown from a temporary blob URL.
export async function loadChatPicture(path: string): Promise<string> {
  const r = await api.get<Blob>(path, { responseType: 'blob' });
  return URL.createObjectURL(r.data);
}
