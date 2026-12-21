import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PostsController } from '../controllers/posts.controller';
import { Comment } from '../models/comment.entity';
import { PostLike } from '../models/post-like.entity';
import { Post } from '../models/post.entity';
import { User } from '../models/user.entity';
import { ImageService } from '../services/image.service';
import { PostsService } from '../services/posts.service';
import { FriendsModule } from './friends.module';
import { NotificationsModule } from './notifications.module';

// R10 posts and instants, R17 likes and comments. FriendsModule answers "who may see this post?".
@Module({
  imports: [TypeOrmModule.forFeature([Post, PostLike, Comment, User]), FriendsModule, NotificationsModule],
  controllers: [PostsController],
  providers: [PostsService, ImageService],
  exports: [ImageService], // profile pictures (R11) can reuse the same cleaning
})
export class PostsModule {}
