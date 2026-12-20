import { IsIn, IsOptional } from 'class-validator';
import { BLOCK_REVIEW_STATUSES } from '../models/block-review-request.entity';

export class BlockReviewQueryDto {
  @IsOptional()
  @IsIn(BLOCK_REVIEW_STATUSES)
  status?: (typeof BLOCK_REVIEW_STATUSES)[number];
}
