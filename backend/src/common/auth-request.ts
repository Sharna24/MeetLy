export interface AuthRequest {
  user: { sub: string; role?: string; adm?: boolean };
}