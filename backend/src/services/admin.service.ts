import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from '../models/user.entity';
import { Report } from '../models/report.entity';

@Injectable()
export class AdminService {
  constructor(
    @InjectRepository(User) private usersRepo: Repository<User>,
    @InjectRepository(Report) private reportsRepo: Repository<Report>,
  ) {}

  async getDashboardData() {
    const allUsers = await this.usersRepo.find({
      order: { createdAt: 'DESC' },
    });
    const unverifiedFaculty = allUsers.filter(
      (u) => u.role === 'faculty' && !u.isVerified,
    );
    const reports = await this.reportsRepo.find({
      order: { createdAt: 'DESC' },
    });

    // Business Logic Summary Stats
    const totalReports = reports.length;
    const openReports = reports.filter(
      (r) => r.status === 'open' || r.status === 'pending',
    ).length;
    const resolvedReports = totalReports - openReports;
    const resolutionRate =
      totalReports === 0
        ? 100
        : Math.round((resolvedReports / totalReports) * 100);

    const highRiskCount = allUsers.filter(
      (u) => u.status === 'active' && u.warningCount >= 2,
    ).length;
    const blockedCount = allUsers.filter((u) => u.status === 'blocked').length;

    // Weekly Engagement Leader (MVP)
    let mvp: { id: string; name: string | null; email: string; score: number } | null = null;
    for (const u of allUsers) {
      if (u.role !== 'student') continue;
      const score =
        (u.postCount || 0) * 3 +
        (u.commentCount || 0) * 2 +
        (u.pokeCount || 0);
      if (!mvp || score > mvp.score) {
        mvp = { id: u.id, name: u.name, email: u.email, score };
      }
    }

    return {
      stats: {
        totalUsers: allUsers.length,
        totalReports,
        openReports,
        resolutionRate,
        highRiskCount,
        blockedCount,
        mvp,
      },
      unverifiedFaculty,
      allUsers,
      reports,
    };
  }

  async verifyFaculty(userId: string) {
    const user = await this.usersRepo.findOneBy({ id: userId });
    if (!user) throw new NotFoundException('User not found');
    user.isVerified = true;
    return this.usersRepo.save(user);
  }

  async warnUser(userId: string, message: string, category = 'Policy Warning') {
    const user = await this.usersRepo.findOneBy({ id: userId });
    if (!user) throw new NotFoundException('User not found');
    const history = Array.isArray(user.warnings) ? user.warnings : [];
    history.push({
      message,
      category,
      date: new Date().toISOString(),
    });
    user.warnings = history;
    user.warningCount = (user.warningCount || 0) + 1;
    return this.usersRepo.save(user);
  }

  async blockUser(userId: string) {
    const user = await this.usersRepo.findOneBy({ id: userId });
    if (!user) throw new NotFoundException('User not found');
    user.status = 'blocked';
    user.blockCount = (user.blockCount || 0) + 1;
    return this.usersRepo.save(user);
  }

  async unblockUser(userId: string) {
    const user = await this.usersRepo.findOneBy({ id: userId });
    if (!user) throw new NotFoundException('User not found');
    user.status = 'active';
    return this.usersRepo.save(user);
  }

  async assignBadgeTitle(userId: string, badgeTitle: string | null) {
    const user = await this.usersRepo.findOneBy({ id: userId });
    if (!user) throw new NotFoundException('User not found');
    user.badgeTitle = badgeTitle;
    return this.usersRepo.save(user);
  }

  async resolveReport(
    reportId: string,
    status: 'dismissed' | 'warned' | 'blocked',
    adminNote?: string,
  ) {
    const report = await this.reportsRepo.findOneBy({ id: reportId });
    if (!report) throw new NotFoundException('Report not found');

    report.status = status;
    if (adminNote !== undefined) {
      report.adminNote = adminNote;
    }
    await this.reportsRepo.save(report);

    // Automatically apply the moderation action to the reported user
    if (status === 'warned') {
      await this.warnUser(
        report.reportedUserId,
        adminNote || report.note || 'Warning issued from report review',
        report.category,
      );
    } else if (status === 'blocked') {
      await this.blockUser(report.reportedUserId);
    }

    return report;
  }
}