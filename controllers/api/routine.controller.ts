import {
  BadRequestException, Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query, Req, UploadedFile, UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { JwtAuthGuard } from '../../backend/src/common/guards/jwt-auth.guard';
import { CreateEntryDto } from '../../models/dtos/create-entry.dto';
import { FacultyAvailabilityQueryDto } from '../../models/dtos/faculty-availability-query.dto';
import { ImportConfirmDto } from '../../models/dtos/import-confirm.dto';
import { UpdateEntryDto } from '../../models/dtos/update-entry.dto';
import { FreeTimeService } from '../services/free-time.service';
import { toPerson } from '../services/friends.service';
import { RoutineService } from '../services/routine.service';
import { ScheduleImportService } from '../services/schedule-import.service';
import { VisibilityService } from '../services/visibility.service';

// CONTROLLER (C): every route here needs a logged-in user (the guard),
// and always uses req.user.sub (the logged-in user's id), never an id sent by the browser.
@UseGuards(JwtAuthGuard)
@Controller('routine')
export class RoutineController {
  constructor(
    private readonly routine: RoutineService,
    private readonly freeTime: FreeTimeService,
    private readonly importer: ScheduleImportService,
    private readonly visibility: VisibilityService,
  ) {}

  // R4: a friend's routine, cut down to what they share with me (403 when they share nothing).
  @Get('friends/:friendId')
  async friendRoutine(@Req() req: any, @Param('friendId', ParseUUIDPipe) friendId: string) {
    const { owner, access } = await this.visibility.assertRoutineAccess(req.user.sub, friendId);
    return { person: toPerson(owner), ...(await this.freeTime.sharedView(friendId, access)) };
  }

  @Get('entries')
  async list(@Req() req: any) {
    return { semester: this.routine.semester, entries: await this.routine.list(req.user.sub) };
  }

  @Get('free-time')
  getFreeTime(@Req() req: any) {
    return this.freeTime.forUser(req.user.sub);
  }

  // F6: find verified faculty who are free (office hours or open gaps) in my free slots, with room numbers.
  @Get('faculty-availability')
  getFacultyAvailability(@Req() req: any, @Query() query: FacultyAvailabilityQueryDto) {
    return this.freeTime.facultyAvailability(req.user.sub, query);
  }

  @Post('entries')
  create(@Req() req: any, @Body() dto: CreateEntryDto) {
    return this.routine.create(req.user.sub, dto);
  }

  @Patch('entries/:id')
  update(@Req() req: any, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateEntryDto) {
    return this.routine.update(req.user.sub, id, dto);
  }

  @Delete('entries/:id')
  remove(@Req() req: any, @Param('id', ParseUUIDPipe) id: string) {
    return this.routine.remove(req.user.sub, id);
  }

  // Step 1 of the import: upload a PDF or picture, get back what was found (nothing is saved).
  // The file is kept in memory only and thrown away after the reply. It is never stored.
  @Post('import/preview')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 8 * 1024 * 1024, files: 1 } }))
  preview(@Req() req: any, @UploadedFile() file?: { buffer: Buffer }) {
    if (!file) throw new BadRequestException('Choose a file to upload (field name "file").');
    return this.importer.preview(req.user.sub, file.buffer);
  }

  // Step 2: the student checked the preview; save the classes (all or nothing).
  @Post('import/confirm')
  confirm(@Req() req: any, @Body() dto: ImportConfirmDto) {
    return this.routine.importMany(req.user.sub, dto);
  }
}
