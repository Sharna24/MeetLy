import { Transform } from 'class-transformer';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { MAX_MESSAGE_LENGTH } from '../../backend/src/config/chat.config';

export class SendMessageDto {
  // The text may be empty when a picture is attached (the service checks "text or picture").
  // Spaces at the start and end are removed, so "   " counts as empty.
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsOptional()
  @IsString({ message: 'Write a message first' })
  @MaxLength(MAX_MESSAGE_LENGTH, { message: `A message can have at most ${MAX_MESSAGE_LENGTH} characters` })
  body?: string;
}
