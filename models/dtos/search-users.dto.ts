import { IsString, MaxLength, MinLength } from 'class-validator';

// Query of "search people": /friends/search?q=sam
export class SearchUsersDto {
  @IsString()
  @MinLength(2, { message: 'Type at least 2 letters to search' })
  @MaxLength(60)
  q: string;
}