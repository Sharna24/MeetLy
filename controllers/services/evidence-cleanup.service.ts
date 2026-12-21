import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { existsSync, unlinkSync } from 'fs';
import { basename, join } from 'path';
import { EVIDENCE_UPLOAD_DIR } from '../../backend/src/common/storage';
import { EVIDENCE_RETENTION_DAYS } from '../../backend/src/config/report.config';
import { Report } from '../../models/entities/report.entity';
import { ReportEvidence } from '../../models/entities/report-evidence.entity';

// Deletes evidence snapshots (and copied evidence images) 90 days after a report was
// resolved or dismissed. The report row itself is kept for the admin history.
@Injectable()
export class EvidenceCleanupService {
  private readonly log = new Logger('EvidenceCleanup');

  constructor(
    @InjectRepository(Report) private readonly reports: Repository<Report>,
    @InjectRepository(ReportEvidence) private readonly evidence: Repository<ReportEvidence>,
  ) {}

  async cleanupExpired(now = new Date()) {
    const cutoff = new Date(now.getTime() - EVIDENCE_RETENTION_DAYS * 24 * 60 * 60 * 1000);
    const expiredReports = await this.reports
      .createQueryBuilder('r')
      .where("(r.validatedStatus IN ('resolved', 'dismissed') OR r.status IN ('dismissed', 'warned', 'blocked', 'resolved'))")
      .andWhere('COALESCE(r.resolvedAt, r.createdAt) <= :cutoff', { cutoff })
      .getMany();

    let reportsCleaned = 0;
    let evidenceDeleted = 0;
    let filesDeleted = 0;

    for (const report of expiredReports) {
      const rows = await this.evidence.find({ where: { reportId: report.id } });
      if (rows.length === 0) continue;

      const files = rows
        .map((r) => r.evidenceImageFile)
        .filter((f): f is string => Boolean(f));

      await this.evidence.delete({ reportId: report.id });
      for (const file of files) {
        const safe = basename(file);
        const path = join(EVIDENCE_UPLOAD_DIR, safe);
        if (!existsSync(path)) continue;
        try {
          unlinkSync(path);
          filesDeleted++;
        } catch (e) {
          this.log.warn(`Could not delete evidence image ${safe}: ${(e as Error).message}`);
        }
      }
      reportsCleaned++;
      evidenceDeleted += rows.length;
    }

    if (reportsCleaned > 0) {
      this.log.log(`Cleaned evidence for ${reportsCleaned} resolved reports (${evidenceDeleted} rows, ${filesDeleted} images)`);
    }
    return { reportsCleaned, evidenceDeleted, filesDeleted };
  }
}
