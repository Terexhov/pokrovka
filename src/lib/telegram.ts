import crypto from 'crypto';
import type { RequestHandler } from 'express';
import type { TelegramUser } from '../types';

const DEV_SKIP = process.env.DEV_SKIP_INITDATA === '1';

/**
 * Проверка подписи initData по алгоритму Telegram WebApp:
 * secret = HMAC_SHA256("WebAppData", bot_token), hash = HMAC_SHA256(secret, data_check_string).
 */
export function validateInitData(
  initData: string,
  botToken: string,
  maxAgeSeconds = 86_400,
): TelegramUser | null {
  if (!initData || !botToken) return null;

  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  if (!hash) return null;

  params.delete('hash');
  const dataCheckString = [...params.entries()]
    .map(([key, value]) => `${key}=${value}`)
    .sort()
    .join('\n');

  const secretKey = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
  const calculated = crypto.createHmac('sha256', secretKey).update(dataCheckString).digest();
  const received = Buffer.from(hash, 'hex');
  if (received.length !== calculated.length || !crypto.timingSafeEqual(calculated, received)) {
    return null;
  }

  // Отсекаем слишком старые initData (replay).
  const authDate = Number(params.get('auth_date'));
  if (!authDate || Date.now() / 1000 - authDate > maxAgeSeconds) return null;

  const rawUser = params.get('user');
  if (!rawUser) return null;
  try {
    return JSON.parse(rawUser) as TelegramUser;
  } catch {
    return null;
  }
}

export const requireTelegram: RequestHandler = (req, res, next) => {
  const initData = req.get('X-Telegram-Init-Data') ?? '';

  if (DEV_SKIP && !initData) {
    req.telegramUser = { id: 0, username: 'dev', first_name: 'Dev', language_code: 'ru' };
    next();
    return;
  }

  const user = validateInitData(initData, process.env.BOT_TOKEN ?? '');
  if (!user) {
    res.status(401).json({ error: 'invalid telegram init data' });
    return;
  }

  req.telegramUser = user;
  next();
};
