import { Router } from 'express';
import { asyncHandler } from '../lib/async-handler';
import { prisma } from '../lib/prisma';
import { requireTelegram } from '../lib/telegram';
import type { VisitBody } from '../types';

const router = Router();

const clip = (value: string, max: number) => value.slice(0, max);

router.get(
  '/plays',
  requireTelegram,
  asyncHandler(async (_req, res) => {
    const plays = await prisma.play.findMany({
      where: { published: true },
      orderBy: [{ isCurrent: 'desc' }, { createdAt: 'desc' }],
    });
    res.json(plays);
  }),
);

router.post(
  '/metrics/visit',
  requireTelegram,
  asyncHandler(async (req, res) => {
    const user = req.telegramUser!;
    const body = (req.body ?? {}) as VisitBody;
    const userAgent = body.user_agent ?? req.get('user-agent') ?? null;

    await prisma.visit.create({
      data: {
        telegramId: String(user.id),
        username: user.username ?? null,
        firstName: user.first_name ?? null,
        languageCode: user.language_code ?? null,
        startParam: body.start_param ? clip(String(body.start_param), 512) : null,
        userAgent: userAgent ? clip(userAgent, 512) : null,
      },
    });

    res.status(204).end();
  }),
);

export default router;
