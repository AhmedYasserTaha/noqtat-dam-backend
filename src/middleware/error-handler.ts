import type { ErrorRequestHandler } from 'express';
import { AppError } from '../errors';
import { ZodError } from 'zod';
const errorHandler: ErrorRequestHandler = (
  error: unknown,
  _req,
  res,
  _next
) => {
  if (error instanceof AppError) {
    res.status(error.status).json({ error: error.message });
    return;
  }
  if (error instanceof ZodError) {
    res
      .status(400)
      .json({ error: error.issues[0]?.message || 'invalid input' });
    return;
  }
  const type =
    error && typeof error === 'object' && 'type' in error
      ? error.type
      : undefined;
  if (type === 'entity.too.large') {
    res.status(413).json({ error: 'request body too large' });
    return;
  }
  if (type === 'entity.parse.failed') {
    res.status(400).json({ error: 'invalid JSON' });
    return;
  }
  console.error(error);
  res.status(500).json({ error: 'server error' });
};
export = errorHandler;
