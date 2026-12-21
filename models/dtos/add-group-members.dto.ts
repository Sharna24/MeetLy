import { ArrayMaxSize, ArrayMinSize, IsArray, IsUUID } from 'class-validator';
import { MAX_GROUP_MEMBERS } from '../../backend/src/config/groups.config';

export class AddGroupMembersDto {
  @IsArray()
  @ArrayMinSize(1, { message: 'Pick at least one friend' })
  @ArrayMaxSize(MAX_GROUP_MEMBERS - 1)
  @IsUUID('all', { each: true })
  userIds: string[];
}
