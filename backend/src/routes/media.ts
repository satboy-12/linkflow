import { Router } from 'express';
import multer from 'multer';
import fs from 'node:fs';
import path from 'node:path';
import { v4 as uuidv4 } from 'uuid';
import { env } from '../config/env.js';
import { getDb } from '../db/index.js';
import { requireAuth } from '../middleware/auth.js';

export const mediaRouter = Router();
mediaRouter.use(requireAuth);

fs.mkdirSync(env.uploadDir, { recursive: true });

const ALLOWED_MIME: Record<string, 'image' | 'video' | 'document'> = {
  'image/jpeg': 'image',
  'image/png': 'image',
  'image/gif': 'image',
  'image/webp': 'image',
  'video/mp4': 'video',
  'video/quicktime': 'video',
  'application/pdf': 'document',
};

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, env.uploadDir),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).replace(/[^a-zA-Z0-9.]/g, '');
    cb(null, `${uuidv4()}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: env.maxFileSizeMb * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIME[file.mimetype]) {
      cb(new Error(`Unsupported file type: ${file.mimetype}`));
      return;
    }
    cb(null, true);
  },
});

mediaRouter.get('/', async (req, res) => {
  const db = await getDb();
  const media = await db.query(
    'SELECT * FROM post_media WHERE user_id = ? ORDER BY created_at DESC',
    [req.user!.id]
  );
  res.json({ media });
});

mediaRouter.post('/upload', upload.single('file'), async (req, res) => {
  if (!req.file) {
    res.status(400).json({ error: 'No file uploaded' });
    return;
  }

  const mediaType = ALLOWED_MIME[req.file.mimetype] || 'image';
  const id = uuidv4();
  const now = new Date().toISOString();
  const publicUrl = `/uploads/${req.file.filename}`;

  const db = await getDb();
  await db.run(
    `INSERT INTO post_media (id, user_id, post_id, media_type, original_name, mime_type, file_size, storage_path, public_url, created_at)
     VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      req.user!.id,
      mediaType,
      req.file.originalname,
      req.file.mimetype,
      req.file.size,
      req.file.path,
      publicUrl,
      now,
    ]
  );

  res.status(201).json({
    media: {
      id,
      media_type: mediaType,
      original_name: req.file.originalname,
      mime_type: req.file.mimetype,
      file_size: req.file.size,
      public_url: publicUrl,
      created_at: now,
    },
  });
});

mediaRouter.delete('/:id', async (req, res) => {
  const db = await getDb();
  const row = await db.get<{ storage_path: string }>(
    'SELECT storage_path FROM post_media WHERE id = ? AND user_id = ?',
    [req.params.id, req.user!.id]
  );
  if (!row) {
    res.status(404).json({ error: 'Media not found' });
    return;
  }

  await db.run('DELETE FROM post_media WHERE id = ? AND user_id = ?', [
    req.params.id,
    req.user!.id,
  ]);
  try {
    if (fs.existsSync(row.storage_path)) fs.unlinkSync(row.storage_path);
  } catch {
    // ignore file unlink error
  }
  res.json({ ok: true });
});
