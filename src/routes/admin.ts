import fs from 'fs';
import path from 'path';
import { Router } from 'express';
import multer from 'multer';
import { ADMIN_COOKIE, checkAdminPassword, requireAdmin } from '../lib/admin-auth';
import { asyncHandler } from '../lib/async-handler';
import { prisma } from '../lib/prisma';
import type { Audience, Stage } from '../types';

const STAGES: Stage[] = ['small', 'large'];
const AUDIENCES: Audience[] = ['kids', 'adults'];

const UPLOADS_DIR = path.join(process.cwd(), 'uploads');
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const upload = multer({
  storage: multer.diskStorage({
    destination: UPLOADS_DIR,
    filename: (_req, file, cb) => {
      const safeName = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
      cb(null, `${Date.now()}-${safeName}`);
    },
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => cb(null, file.mimetype.startsWith('image/')),
});

interface PlayInput {
  title: string;
  description: string;
  photoUrl: string | null;
  widgetUrl: string;
  stage: Stage;
  audience: Audience;
  isCurrent: boolean;
  published: boolean;
}

function parsePlayInput(
  body: Record<string, unknown>,
  file?: Express.Multer.File,
): { data: PlayInput | null; errors: string[] } {
  const title = String(body.title ?? '').trim();
  const widgetUrl = String(body.widgetUrl ?? '').trim();
  const stage = String(body.stage ?? '');
  const audience = String(body.audience ?? '');
  const photoUrl = String(body.photoUrl ?? '').trim() || null;

  const errors: string[] = [];
  if (!title) errors.push('title');
  if (!widgetUrl) errors.push('widgetUrl');
  if (!STAGES.includes(stage as Stage)) errors.push('stage');
  if (!AUDIENCES.includes(audience as Audience)) errors.push('audience');
  if (errors.length) return { data: null, errors };

  return {
    errors,
    data: {
      title,
      description: String(body.description ?? '').trim(),
      widgetUrl,
      stage: stage as Stage,
      audience: audience as Audience,
      photoUrl: file ? `/uploads/${file.filename}` : photoUrl,
      isCurrent: body.isCurrent === 'true',
      published: body.published === 'true',
    },
  };
}

const router = Router();

router.post('/login', (req, res) => {
  if (!checkAdminPassword(req.body?.password)) {
    res.status(401).json({ error: 'wrong password' });
    return;
  }

  res.cookie(ADMIN_COOKIE, '1', {
    httpOnly: true,
    sameSite: 'lax',
    signed: true,
    secure: process.env.NODE_ENV === 'production',
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/',
  });
  res.status(204).end();
});

router.post('/logout', (_req, res) => {
  res.clearCookie(ADMIN_COOKIE, { path: '/' });
  res.status(204).end();
});

router.use(requireAdmin);

router.get(
  '/plays',
  asyncHandler(async (_req, res) => {
    const plays = await prisma.play.findMany({
      orderBy: [{ isCurrent: 'desc' }, { createdAt: 'desc' }],
    });
    res.json(plays);
  }),
);

router.post(
  '/plays',
  upload.single('photo'),
  asyncHandler(async (req, res) => {
    const { data, errors } = parsePlayInput(req.body as Record<string, unknown>, req.file);
    if (!data) {
      res.status(400).json({ error: `required: ${errors.join(', ')}` });
      return;
    }

    const play = await prisma.$transaction(async (tx) => {
      // Только один is_current=true.
      if (data.isCurrent) {
        await tx.play.updateMany({ where: { isCurrent: true }, data: { isCurrent: false } });
      }
      return tx.play.create({ data });
    });

    res.status(201).json(play);
  }),
);

router.put(
  '/plays/:id',
  upload.single('photo'),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'bad id' });
      return;
    }

    const exists = await prisma.play.findUnique({ where: { id } });
    if (!exists) {
      res.status(404).json({ error: 'not found' });
      return;
    }

    const { data, errors } = parsePlayInput(req.body as Record<string, unknown>, req.file);
    if (!data) {
      res.status(400).json({ error: `required: ${errors.join(', ')}` });
      return;
    }

    const play = await prisma.$transaction(async (tx) => {
      if (data.isCurrent) {
        await tx.play.updateMany({
          where: { isCurrent: true, id: { not: id } },
          data: { isCurrent: false },
        });
      }
      return tx.play.update({ where: { id }, data });
    });

    res.json(play);
  }),
);

router.delete(
  '/plays/:id',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'bad id' });
      return;
    }
    await prisma.play.deleteMany({ where: { id } });
    res.status(204).end();
  }),
);

router.get(
  '/metrics',
  asyncHandler(async (_req, res) => {
    const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

    const [total, last7Days, top] = await Promise.all([
      prisma.visit.count(),
      prisma.visit.count({ where: { createdAt: { gte: since } } }),
      prisma.visit.groupBy({
        by: ['startParam'],
        where: { startParam: { not: null } },
        _count: { startParam: true },
        orderBy: { _count: { startParam: 'desc' } },
        take: 10,
      }),
    ]);

    res.json({
      total,
      last7Days,
      topStartParams: top.map((row) => ({
        startParam: row.startParam,
        count: row._count.startParam,
      })),
    });
  }),
);

export default router;
