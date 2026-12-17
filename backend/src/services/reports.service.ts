import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Report } from '../models/report.entity';
import { User } from '../models/user.entity';
import { CreateReportDto } from '../dtos/create-report.dto';

@Injectable()
export class ReportsService {
  constructor(
    @InjectRepository(Report) private reportsRepo: Repository<Report>,
    @InjectRepository(User) private usersRepo: Repository<User>,
  ) {}

  async create(reporterId: string, dto: CreateReportDto) {
    if (dto.reportedUserId === reporterId) {
      throw new BadRequestException('You cannot report yourself');
    }

    const target = await this.usersRepo.findOneBy({ id: dto.reportedUserId });
    if (!target) throw new NotFoundException('User not found');

    const category = dto.category.trim();
    const note = dto.note.trim();
    if (!category || !note) {
      throw new BadRequestException('Category and details are required');
    }

    const duplicate = await this.reportsRepo.findOneBy({
      reporterId,
      reportedUserId: dto.reportedUserId,
      status: 'open',
    });
    if (duplicate) {
      throw new ConflictException('You already have an open report for this user');
    }

    const report = this.reportsRepo.create({
      reporterId,
      reportedUserId: dto.reportedUserId,
      category,
      note,
      status: 'open',
      adminNote: null,
    });
    return this.reportsRepo.save(report);
  }
}
