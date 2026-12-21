import { Transform } from 'class-transformer';
import { IsString, MaxLength, MinLength } from 'class-validator';
import { MAX_GROUP_NAME } from '../../backend/src/config/groups.config';

export class UpdateGroupDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: 'Give the group a name' })
  @MinLength(1, { message: 'Give the group a name' })
  @MaxLength(MAX_GROUP_NAME, { message: `A group name can have at most ${MAX_GROUP_NAME} characters` })
  name: string;
}
