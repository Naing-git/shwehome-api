import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Router, type RequestHandler } from 'express';
import multer from 'multer';
import { AppError } from '../utils/errors.js';

const ALLOWED_MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

export function createUploadsRouter(uploadsDir: string, requireAuth: RequestHandler): Router {
  const router = Router();
  fs.mkdirSync(uploadsDir, { recursive: true });

  const storage = multer.diskStorage({
    destination: (_req, _file, cb) => {
      fs.mkdirSync(uploadsDir, { recursive: true });
      cb(null, uploadsDir);
    },
    filename: (_req, file, cb) => {
      const ext = ALLOWED_MIME_TO_EXT[file.mimetype] ?? path.extname(file.originalname) ?? '.jpg';
      cb(null, `${crypto.randomUUID()}${ext}`);
    },
  });

  const upload = multer({
    storage,
    limits: {
      fileSize: 5 * 1024 * 1024, // 5 MB
      files: 10,
    },
    fileFilter: (_req, file, cb) => {
      if (ALLOWED_MIME_TO_EXT[file.mimetype]) {
        cb(null, true);
      } else {
        cb(new AppError(400, 'VALIDATION_ERROR', 'Only JPEG, PNG, and WebP images are allowed'));
      }
    },
  });

  router.post('/photos', requireAuth, upload.array('photos', 10), (req, res) => {
    const files = (req.files as Express.Multer.File[] | undefined) ?? [];
    if (files.length === 0) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Please attach at least one image file');
    }

    const urls = files.map((file) => `/uploads/${file.filename}`);
    res.status(201).json({ urls });
  });

  return router;
}
