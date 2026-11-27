import type { RequestHandler } from 'express';

// Express 4 не ловит reject из async-хендлеров — прокидываем в error middleware.
export const asyncHandler =
  (fn: RequestHandler): RequestHandler =>
  (req, res, next) =>
    Promise.resolve(fn(req, res, next)).catch(next);
