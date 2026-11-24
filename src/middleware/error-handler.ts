import type { ErrorRequestHandler } from 'express';
import { AppError } from '../errors';
import { ZodError } from 'zod';
import { errorBody, langOf } from '../i18n/messages';
// الرد: { error } (رسالة إنجليزية ثابتة للتوافق) + { code } كود ثابت + { message } بلغة المستخدم.
const errorHandler: ErrorRequestHandler = (
  error: unknown,
  req,
  res,
  _next
) => {
  const lang = langOf(req);
  if (error instanceof AppError) {
    res.status(error.status).json(errorBody(error.message, error.status, lang));
    return;
  }
  if (error instanceof ZodError) {
    res
      .status(400)
      .json(errorBody(error.issues[0]?.message || 'invalid input', 400, lang));
    return;
  }
  const type =
    error && typeof error === 'object' && 'type' in error
      ? error.type
      : undefined;
  if (type === 'entity.too.large') {
    res.status(413).json(errorBody('request body too large', 413, lang));
    return;
  }
  if (type === 'entity.parse.failed') {
    res.status(400).json(errorBody('invalid JSON', 400, lang));
    return;
  }
  console.error(error);
  res.status(500).json(errorBody('server error', 500, lang));
};
export = errorHandler;
