import { join } from 'path';

// All user-uploaded files live under backend/uploads.
// Evidence snapshots are copied into their own folder so deleting/editing the
// original content can never change or remove what the admin sees.
export const UPLOAD_ROOT = join(__dirname, '..', '..', 'uploads');
// Evidence snapshots (and copied evidence images) live in their own folder.
export const EVIDENCE_UPLOAD_DIR = join(UPLOAD_ROOT, 'evidence');

// Accepted image types for evidence images.
export const IMAGE_EXTENSIONS: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/gif': '.gif',
  'image/webp': '.webp',
};
