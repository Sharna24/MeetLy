import { existsSync } from 'fs';
import { join, resolve } from 'path';

// Works whether started from backend/ (nest start, npm --prefix backend, jest)
// or from the repository root.
const BACKEND_ROOT = existsSync(join(process.cwd(), 'backend', 'package.json'))
  ? join(process.cwd(), 'backend')
  : resolve(process.cwd());

// All user-uploaded files live under backend/uploads.
// Evidence snapshots are copied into their own folder so deleting/editing the
// original content can never change or remove what the admin sees.
export const UPLOAD_ROOT = process.env.UPLOAD_ROOT ?? join(BACKEND_ROOT, 'uploads');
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
