import crypto from 'crypto';
import type { RequestHandler } from 'express';

export const ADMIN_COOKIE = 'admin_session';

export function checkAdminPassword(input: unknown): boolean {
  const expected = process.env.ADMIN_PASSWORD ?? '';
  if (!expected || typeof input !== 'string') return false;

  const actual = Buffer.from(input);
  const target = Buffer.from(expected);
  return actual.length === target.length && crypto.timingSafeEqual(actual, target);
}

export const requireAdmin: RequestHandler = (req, res, next) => {
  if (req.signedCookies?.[ADMIN_COOKIE] === '1') {
    next();
    return;
  }
  res.status(401).json({ error: 'unauthorized' });
};
