import { IsOptional, IsUUID } from 'class-validator';

// R10: GET /posts?authorId=... shows only that person's posts (me or a friend), e.g. for a profile.
export class FeedQueryDto {
  @IsOptional()
  @IsUUID()
  authorId?: string;
}
