import { Router, type RequestHandler } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import type { AppPrisma } from '../db/index.js';
import { serializeUser } from '../services/listings.js';
import { AppError } from '../utils/errors.js';
import { getRequestLang, tApi } from '../utils/i18n.js';
import { signAuthToken } from '../utils/jwt.js';

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80),
  email: z.string().trim().email('Please provide a valid email address').max(120),
  password: z.string().min(8, 'Password must be at least 8 characters').max(100),
  phone: z.string().trim().min(6, 'Phone number is required').max(30),
});

const loginSchema = z.object({
  email: z.string().trim().email('Please provide a valid email address'),
  password: z.string().min(1, 'Password is required'),
});

const updateMeSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80).optional(),
  phone: z.string().trim().min(6, 'Phone number must be at least 6 characters').max(30).optional(),
  bio: z.string().trim().max(500).nullable().optional(),
  avatarUrl: z
    .string()
    .trim()
    .refine(
      (val) => val.startsWith('http://') || val.startsWith('https://') || val.startsWith('/uploads/'),
      'Avatar must be a valid URL or uploaded image path',
    )
    .nullable()
    .optional(),
});

export function createAuthRouter(prisma: AppPrisma, requireAuth: RequestHandler): Router {
  const router = Router();

  router.post('/register', async (req, res) => {
    const lang = getRequestLang(req);
    const input = registerSchema.parse(req.body);
    const normalizedEmail = input.email.toLowerCase();

    const existing = await prisma.user.findUnique({
      where: { email: normalizedEmail },
      select: { id: true },
    });

    if (existing) {
      throw new AppError(409, 'CONFLICT', tApi(lang, 'emailExists'), {
        email: [tApi(lang, 'emailExistsField')],
      });
    }

    const passwordHash = await bcrypt.hash(input.password, 10);
    const created = await prisma.user.create({
      data: {
        name: input.name,
        email: normalizedEmail,
        passwordHash,
        phone: input.phone,
        avatarUrl: null,
        bio: null,
      },
    });

    const token = signAuthToken({ sub: created.id, email: created.email });

    res.status(201).json({
      token,
      user: serializeUser(created),
    });
  });

  router.post('/login', async (req, res) => {
    const lang = getRequestLang(req);
    const input = loginSchema.parse(req.body);
    const normalizedEmail = input.email.toLowerCase();

    const user = await prisma.user.findUnique({ where: { email: normalizedEmail } });
    if (!user) {
      throw new AppError(401, 'UNAUTHORIZED', tApi(lang, 'invalidCredentials'));
    }

    const valid = await bcrypt.compare(input.password, user.passwordHash);
    if (!valid) {
      throw new AppError(401, 'UNAUTHORIZED', tApi(lang, 'invalidCredentials'));
    }

    const token = signAuthToken({ sub: user.id, email: user.email });
    res.json({
      token,
      user: serializeUser(user),
    });
  });

  router.get('/me', requireAuth, (req, res) => {
    res.json({ user: serializeUser(req.authUser!) });
  });

  router.patch('/me', requireAuth, async (req, res) => {
    const input = updateMeSchema.parse(req.body);
    const userId = req.authUser!.id;

    const updated = await prisma.user.update({
      where: { id: userId },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.phone !== undefined ? { phone: input.phone } : {}),
        ...(input.bio !== undefined ? { bio: input.bio } : {}),
        ...(input.avatarUrl !== undefined ? { avatarUrl: input.avatarUrl } : {}),
      },
    });

    res.json({ user: serializeUser(updated) });
  });

  return router;
}
