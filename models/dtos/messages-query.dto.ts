import { IsOptional, IsUUID } from 'class-validator';

// /chat/with/FRIEND_ID?before=MESSAGE_ID  loads the messages that came before that one.
export class MessagesQueryDto {
  @IsOptional()
  @IsUUID(undefined, { message: 'before must be a message id' })
  before?: string;
}
