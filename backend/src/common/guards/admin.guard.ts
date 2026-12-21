import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
} from '@nestjs/common';

@Injectable()
export class AdminGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest();
    if (!req.user || req.user.role !== 'admin') {
      throw new ForbiddenException('Admin access only');
    }
    if (req.user.adm !== true) {
      throw new ForbiddenException('Admin verification needed: sign in with the emailed code');
    }
    return true;
  }
}