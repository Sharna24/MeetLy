import { IsString, MaxLength } from 'class-validator';
import { MAX_COMMENT_LENGTH } from '../../backend/src/config/posts.config';

// R17: a new comment. An empty or blank comment is refused in the service.
export class CreateCommentDto {
  @IsString()
  @MaxLength(MAX_COMMENT_LENGTH)
  body: string;
}
