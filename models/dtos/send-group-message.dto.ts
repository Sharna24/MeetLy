import { Transform } from 'class-transformer';
import { IsString, MaxLength, MinLength } from 'class-validator';
import { MAX_MESSAGE_LENGTH } from '../../backend/src/config/chat.config';

export class SendGroupMessageDto {
  // Spaces at the start and end are removed, so "   " counts as empty.
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: 'Write a message first' })
  @MinLength(1, { message: 'Write a message first' })
  @MaxLength(MAX_MESSAGE_LENGTH, { message: `A message can have at most ${MAX_MESSAGE_LENGTH} characters` })
  body: string;
}
