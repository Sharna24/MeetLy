import { Type } from 'class-transformer';
import {
  IsArray,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  IsUUID,
  MaxLength,
  ValidateNested,
} from 'class-validator';

export class NoticeAttachmentDto {
  @IsIn(['pdf', 'link'])
  type: 'pdf' | 'link';

  @IsOptional()
  @IsString()
  @MaxLength(150)
  name?: string;

  // Required for PDFs: the id returned by POST /admin/notices/attachments.
  @IsOptional()
  @IsUUID('4')
  id?: string;

  // Required for links: an http(s) URL.
  @IsOptional()
  @IsUrl({ require_protocol: true, protocols: ['http', 'https'] })
  @MaxLength(1000)
  url?: string;
}

export class CreateNoticeDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  title: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  body: string;

  // Who can see the notice: everyone, or users in the chosen departments.
  @IsIn(['all', 'departments'])
  audienceType: 'all' | 'departments';

  // Required when audienceType is 'departments'.
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @MaxLength(100, { each: true })
  departments?: string[];

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => NoticeAttachmentDto)
  attachments?: NoticeAttachmentDto[];
}
