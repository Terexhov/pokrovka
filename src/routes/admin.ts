import fs from 'fs';
import path from 'path';
import { Router } from 'express';
import multer from 'multer';
import { ADMIN_COOKIE, checkAdminPassword, requireAdmin } from '../lib/admin-auth';
import { asyncHandler } from '../lib/async-handler';
import { buildMetricsWorkbook } from '../lib/excel';
import { buildMetrics } from '../lib/metrics';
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
  ageRating: string | null;
  startsAt: Date | null;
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
  const ageRating = String(body.ageRating ?? '').trim().slice(0, 8) || null;
  const startsAtRaw = String(body.startsAt ?? '').trim();

  const errors: string[] = [];
  if (!title) errors.push('title');
  if (!widgetUrl) errors.push('widgetUrl');
  if (!STAGES.includes(stage as Stage)) errors.push('stage');
  if (!AUDIENCES.includes(audience as Audience)) errors.push('audience');

  let startsAt: Date | null = null;
  if (startsAtRaw) {
    const parsed = new Date(startsAtRaw);
    if (Number.isNaN(parsed.getTime())) errors.push('startsAt');
    else startsAt = parsed;
  }

  if (errors.length) return { data: null, errors };

  return {
    errors,
    data: {
      title,
      description: String(body.description ?? '').trim(),
      widgetUrl,
      stage: stage as Stage,
      audience: audience as Audience,
      ageRating,
      photoUrl: file ? `/uploads/${file.filename}` : photoUrl,
      startsAt,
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
    const plays = await prisma.play.findMany();
    // Хронология: ближайшие показы сверху, записи без даты — в конце.
    plays.sort((a, b) => {
      if (a.startsAt && b.startsAt) return a.startsAt.getTime() - b.startsAt.getTime();
      if (a.startsAt) return -1;
      if (b.startsAt) return 1;
      return b.createdAt.getTime() - a.createdAt.getTime();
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
    res.json(await buildMetrics());
  }),
);

router.delete(
  '/metrics',
  asyncHandler(async (_req, res) => {
    // Удаляем только собранную статистику; спектакли остаются на месте.
    const [events, visits] = await prisma.$transaction([
      prisma.event.deleteMany(),
      prisma.visit.deleteMany(),
    ]);

    res.json({ deleted: { visits: visits.count, events: events.count } });
  }),
);

router.get(
  '/metrics/export',
  asyncHandler(async (_req, res) => {
    const data = await buildMetrics({ includeRaw: true });
    const buffer = await buildMetricsWorkbook(data);
    const stamp = new Date().toISOString().slice(0, 10);

    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader('Content-Disposition', `attachment; filename="metrics-${stamp}.xlsx"`);
    res.setHeader('Content-Length', String(buffer.length));
    res.send(buffer);
  }),
);

export default router;
