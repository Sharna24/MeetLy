import { ForbiddenException, Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { User, UserRole } from '../../models/entities/user.entity';
import { AdminTasksService } from './admin-tasks.service';
import { BlockReviewsService } from './block-reviews.service';
import { GoogleVerifier } from './google-verifier.service';
import { UsersService } from './users.service';

@Injectable()
export class AuthService {
  private readonly log = new Logger('Auth');
  private studentDomain: string;
  private facultyDomain: string;

  constructor(
    private readonly google: GoogleVerifier,
    private readonly users: UsersService,
    private readonly jwt: JwtService,
    private readonly tasks: AdminTasksService,
    private readonly blockReviews: BlockReviewsService,
    private readonly config: ConfigService,
  ) {
    this.studentDomain = (config.get<string>('STUDENT_DOMAIN') ?? 'g.bracu.ac.bd').toLowerCase();
    this.facultyDomain = (config.get<string>('FACULTY_DOMAIN') ?? 'bracu.ac.bd').toLowerCase();
  }

  // Emails listed in ADMIN_EMAILS (comma-separated) automatically get the admin role on login.
  private isConfiguredAdmin(email: string): boolean {
    const raw = this.config.get<string>('ADMIN_EMAILS') ?? '';
    return raw
      .split(',')
      .map((entry) => entry.trim().toLowerCase())
      .filter(Boolean)
      .includes(email.toLowerCase());
  }

  // Which role does this email get? Returns null if the domain is not allowed.
  roleForEmail(email: string): UserRole | null {
    const domain = email.toLowerCase().split('@')[1];
    if (domain === this.studentDomain) return 'student';
    if (domain === this.facultyDomain) return 'faculty';
    return null;
  }

  // The whole login: verify with Google, check the domain, find or create the user, make a token.
  async loginWithGoogle(idToken: string): Promise<{ user: User; token: string }> {
    const profile = await this.google.verify(idToken);

    if (!profile.emailVerified) {
      throw new UnauthorizedException('Google email is not verified');
    }

    const email = profile.email.toLowerCase();
    const domainRole = this.roleForEmail(email);
    if (!domainRole) {
      throw new ForbiddenException('Please sign in with your BRAC University Google account');
    }

    const shouldBeAdmin = this.isConfiguredAdmin(email);
    let user = await this.users.findByEmail(email);
    if (!user) {
      user = await this.users.create({
        email,
        googleId: profile.sub,
        name: profile.name ?? null,
        avatarUrl: profile.picture ?? null,
        role: shouldBeAdmin ? 'admin' : domainRole,
        isVerified: shouldBeAdmin || domainRole === 'student',
        status: 'active',
      });
    } else if (shouldBeAdmin && (user.role !== 'admin' || !user.isVerified)) {
      user = (await this.users.promoteToAdmin(user.id)) ?? { ...user, role: 'admin', isVerified: true };
    }
    // A timed suspension ends automatically once its end time has passed.
    if (user.status === 'blocked' && user.suspendedUntil && new Date(user.suspendedUntil).getTime() <= Date.now()) {
      user.status = 'active';
      user.suspendedUntil = null;
      user = (await this.users.reactivateAfterSuspension(user.id)) ?? user;
    }
    if (user.status === 'blocked') {
      // Tell the login page about the latest block-review appeal so it can show the right popup:
      // ask for a review, say it is pending, or say it was rejected.
      let reviewStatus: 'none' | 'pending' | 'rejected' = 'none';
      try {
        const latest = await this.blockReviews.latestForUser(user.id);
        if (latest?.status === 'pending') reviewStatus = 'pending';
        else if (latest?.status === 'rejected') reviewStatus = 'rejected';
      } catch (e) {
        this.log.warn(`Could not read block review status: ${(e as Error).message}`);
      }
      throw new ForbiddenException({
        statusCode: 403,
        error: 'Forbidden',
        message: 'Sorry, your account is blocked by admin',
        blocked: true,
        reviewStatus,
      });
    }

    // A faculty account waiting for verification becomes an admin task (created once).
    if (user.role === 'faculty' && !user.isVerified) {
      try {
        await this.tasks.ensureFacultyVerificationTask(user);
      } catch (e) {
        this.log.warn(`Could not create faculty verification task: ${(e as Error).message}`);
      }
    }

    const token = await this.jwt.signAsync({ sub: user.id, role: user.role });
    return { user, token };
  }
}
