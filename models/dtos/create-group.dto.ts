import { Transform } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { MAX_GROUP_MEMBERS, MAX_GROUP_NAME } from '../../backend/src/config/groups.config';

export class CreateGroupDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: 'Give the group a name' })
  @MinLength(1, { message: 'Give the group a name' })
  @MaxLength(MAX_GROUP_NAME, { message: `A group name can have at most ${MAX_GROUP_NAME} characters` })
  name: string;

  // The friends to add (you are added automatically).
  @IsArray()
  @ArrayMinSize(1, { message: 'Pick at least one friend' })
  @ArrayMaxSize(MAX_GROUP_MEMBERS - 1)
  @IsUUID('all', { each: true })
  memberIds: string[];
}
