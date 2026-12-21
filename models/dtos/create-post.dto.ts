import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { MAX_POST_LENGTH, POST_KINDS, PostKind } from '../../backend/src/config/posts.config';

// R10: the text part of a new post. It arrives as multipart/form-data; the optional picture
// comes in the file field "image". A post needs text, a picture, or both (checked in the service).
export class CreatePostDto {
  @IsOptional()
  @IsString()
  @MaxLength(MAX_POST_LENGTH)
  body?: string;

  // "post" stays; "instant" disappears after 24 hours.
  @IsOptional()
  @IsIn(POST_KINDS)
  kind?: PostKind;
}
