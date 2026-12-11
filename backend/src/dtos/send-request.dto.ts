import { IsUUID } from 'class-validator';

// Body of "send a friend request": who do you want to add?
export class SendRequestDto {
  @IsUUID()
  userId: string;
}