import { Router } from 'express';
import { asyncHandler } from '../lib/async-handler';
import { prisma } from '../lib/prisma';
import { requireTelegram } from '../lib/telegram';
import { parseUserAgent } from '../lib/user-agent';
import type { EventBody, VisitBody } from '../types';

const router = Router();

const clip = (value: string, max: number) => value.slice(0, max);

/** Ссылка из админки выглядит как ?startapp=play<id>. */
const PLAY_START_PARAM = /^play(\d+)$/;

function playIdFromStartParam(startParam?: string | null): number | null {
  const match = PLAY_START_PARAM.exec(startParam ?? '');
  if (!match) return null;
  const id = Number(match[1]);
  return Number.isInteger(id) && id > 0 ? id : null;
}

function appendUtm(rawUrl: string, playId: number, startParam?: string): string {
  try {
    const url = new URL(rawUrl);
    if (!url.searchParams.has('utm_source')) url.searchParams.set('utm_source', 'telegram_miniapp');
    if (!url.searchParams.has('utm_medium')) url.searchParams.set('utm_medium', `play_${playId}`);
    if (startParam && !url.searchParams.has('utm_campaign')) {
      url.searchParams.set('utm_campaign', clip(startParam, 100));
    }
    return url.toString();
  } catch {
    return rawUrl;
  }
}

type PosterPlay = { id: number; startsAt: Date | null; createdAt: Date };

/** Спектакли с датой — по возрастанию; без даты — в конце, свежие выше. */
function byChronology(a: PosterPlay, b: PosterPlay): number {
  if (a.startsAt && b.startsAt) return a.startsAt.getTime() - b.startsAt.getTime();
  if (a.startsAt) return -1;
  if (b.startsAt) return 1;
  return b.createdAt.getTime() - a.createdAt.getTime();
}

router.get(
  '/plays',
  requireTelegram,
  asyncHandler(async (req, res) => {
    const startParam = typeof req.query.start_param === 'string' ? req.query.start_param : undefined;
    const requestedId = playIdFromStartParam(startParam);
    const now = new Date();

    const plays = await prisma.play.findMany({ where: { published: true } });

    // Спектакль из ссылки показываем первым, даже если его дата уже прошла:
    // ссылку отправили именно на него.
    const requested = requestedId === null ? null : plays.find((play) => play.id === requestedId) ?? null;

    // Ниже — все будущие показы по хронологии, включая следующие месяцы:
    // билеты продаются заранее, а афиша может выходить на несколько месяцев.
    // Спектакли без даты не считаются прошедшими и идут в конце.
    const rest = plays.filter(
      (play) => play.id !== requested?.id && (!play.startsAt || play.startsAt >= now),
    );

    const ordered = [...(requested ? [requested] : []), ...rest.sort(byChronology)];

    res.json(
      ordered.map((play) => ({
        ...play,
        widgetUrl: appendUtm(play.widgetUrl, play.id, startParam),
      })),
    );
  }),
);

router.post(
  '/metrics/visit',
  requireTelegram,
  asyncHandler(async (req, res) => {
    const user = req.telegramUser!;
    const body = (req.body ?? {}) as VisitBody;
    const userAgent = clip(body.user_agent ?? req.get('user-agent') ?? '', 512) || null;
    const platform = body.platform ? clip(String(body.platform), 64) : null;
    const timezone = body.timezone ? clip(String(body.timezone), 64) : null;
    const ua = parseUserAgent(userAgent, platform);

    await prisma.visit.create({
      data: {
        telegramId: String(user.id),
        username: user.username ?? null,
        firstName: user.first_name ?? null,
        lastName: user.last_name ?? null,
        languageCode: user.language_code ?? null,
        isPremium: Boolean(user.is_premium),
        platform,
        timezone,
        ip: req.ip ? clip(req.ip, 64) : null,
        device: ua.device,
        browser: ua.browser,
        os: ua.os,
        startParam: body.start_param ? clip(String(body.start_param), 512) : null,
        userAgent,
      },
    });

    res.status(204).end();
  }),
);

router.post(
  '/metrics/event',
  requireTelegram,
  asyncHandler(async (req, res) => {
    const user = req.telegramUser!;
    const body = (req.body ?? {}) as EventBody;
    const type = clip(String(body.type ?? '').trim(), 64);

    if (!type) {
      res.status(400).json({ error: 'type required' });
      return;
    }

    const rawPlayId = Number(body.play_id);
    const playId = Number.isInteger(rawPlayId) && rawPlayId > 0 ? rawPlayId : null;

    await prisma.event.create({
      data: {
        telegramId: String(user.id),
        type,
        playId,
        meta: body.meta ? clip(String(body.meta), 256) : null,
        startParam: body.start_param ? clip(String(body.start_param), 512) : null,
      },
    });

    res.status(204).end();
  }),
);

export default router;
