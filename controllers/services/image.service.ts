import { BadRequestException, Injectable } from '@nestjs/common';
import sharp from 'sharp';
import { IMAGE_MAX_SIDE } from '../../backend/src/config/posts.config';

// Every uploaded picture passes through here before it is saved (R10).
// sharp decodes the picture and writes a brand-new JPEG. Nothing from the old file is copied over
// unless you ask for it (we never call keepMetadata or withMetadata), so the EXIF data, the GPS
// location and the camera details are all gone. On the way it turns the picture the right way up
// and makes it smaller, which also keeps the database small.
@Injectable()
export class ImageService {
  async clean(input: Buffer): Promise<Buffer> {
    try {
      // limitInputPixels: refuse huge pictures (e.g. 16000 x 16000) that would use too much memory.
      return await sharp(input, { limitInputPixels: 40_000_000 })
        .rotate() // use the EXIF orientation once, before it is thrown away
        .resize({ width: IMAGE_MAX_SIDE, height: IMAGE_MAX_SIDE, fit: 'inside', withoutEnlargement: true })
        .flatten({ background: '#ffffff' }) // transparent PNGs get a white background
        .jpeg({ quality: 80, mozjpeg: true })
        .toBuffer();
    } catch {
      throw new BadRequestException('That file is not a picture we can read. Use a JPG, PNG or WebP image');
    }
  }
}
