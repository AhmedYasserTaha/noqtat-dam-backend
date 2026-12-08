import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import type { RequestHandler } from 'express';
import type { Database } from '../../db/types';
import type { UserRow } from '../users/users.types';
import { errorBody, langOf } from '../../i18n/messages';

function hashPassword(password: string) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return salt + ':' + hash;
}

function verifyPassword(password: string, stored: string) {
  const [salt, hash] = String(stored).split(':');
  if (!salt || !hash) return false;
  const candidate = crypto.scryptSync(password, salt, 64);
  return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), candidate);
}

function signToken(userId: number, version = 0) {
  return jwt.sign(
    { sub: String(userId), ver: version, typ: 'access' },
    process.env.JWT_SECRET!,
    {
      expiresIn: (process.env.ACCESS_TOKEN_TTL || '15m') as jwt.SignOptions['expiresIn']
    }
  );
}

function signRefreshToken(userId: number, version = 0) {
  return jwt.sign(
    { sub: String(userId), ver: version, typ: 'refresh' },
    process.env.JWT_SECRET!,
    {
      expiresIn: (process.env.REFRESH_TOKEN_TTL || '30d') as jwt.SignOptions['expiresIn']
    }
  );
}

function verifyRefreshToken(
  token: string
): { userId: number; version: number } | null {
  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET!);
    if (typeof decoded === 'string' || decoded.typ !== 'refresh') return null;
    const userId = Number(decoded.sub);
    const version = Number(decoded.ver);
    if (!Number.isInteger(userId) || !Number.isInteger(version)) return null;
    return { userId, version };
  } catch {
    return null;
  }
}

function signAdminToken(username: string) {
  return jwt.sign(
    { sub: 'admin:' + username, role: 'admin', name: username },
    process.env.JWT_SECRET!,
    { expiresIn: '30d' }
  );
}

function verifyAdminToken(token: string): { name: string } | null {
  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET!);
    if (typeof decoded === 'string' || decoded.role !== 'admin') return null;
    return { name: typeof decoded.name === 'string' ? decoded.name : 'admin' };
  } catch {
    return null;
  }
}

// رقم موبايل مصري: 010 1234 5678 / +20 10 1234 5678 / 0020...  -> 01012345678
function normalizePhone(input: unknown) {
  let p = String(input ?? '').replace(/[\s\-().]/g, '');
  // أرقام هندية-عربية
  p = p.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
  if (p.startsWith('+20')) p = '0' + p.slice(3);
  else if (p.startsWith('0020')) p = '0' + p.slice(4);
  else if (/^20\d{10}$/.test(p)) p = '0' + p.slice(2);
  return /^01[0125]\d{8}$/.test(p) ? p : null;
}

function authRequired(users: {
  find(id: number): Promise<UserRow | null>;
}): RequestHandler {
  return async (req, res, next) => {
    try {
      const header = req.headers.authorization || '';
      const [scheme, token] = header.split(' ');
      if (scheme !== 'Bearer' || !token) {
        return res.status(401).json(errorBody('missing token', 401, langOf(req)));
      }
      let payload: jwt.JwtPayload;
      try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET!);
        if (typeof decoded === 'string' || decoded.typ === 'refresh')
          throw new Error('invalid token');
        payload = decoded;
      } catch {
        return res.status(401).json(errorBody('invalid token', 401, langOf(req)));
      }
      const user = await users.find(Number(payload.sub));
      if (!user) return res.status(401).json(errorBody('unknown user', 401, langOf(req)));
      if (payload.ver !== user.token_version)
        return res.status(401).json(errorBody('session expired', 401, langOf(req)));
      req.user = user;
      next();
    } catch (err) {
      next(err);
    }
  };
}

// حد بسيط للمحاولات في الذاكرة (سيرفر واحد). لو شغّلت أكتر من نسخة استخدم Redis أو بروكسي.
function rateLimit({
  windowMs,
  max
}: {
  windowMs: number;
  max: number;
}): RequestHandler {
  const hits = new Map<string, number[]>();
  return (req, res, next) => {
    const now = Date.now();
    for (const [key, times] of hits)
      if (now - times[times.length - 1]! >= windowMs) hits.delete(key);
    const key = req.ip || 'unknown';
    const recent = (hits.get(key) || []).filter((t) => now - t < windowMs);
    if (recent.length >= max)
      return res.status(429).json(errorBody('too many attempts, try later', 429, langOf(req)));
    recent.push(now);
    hits.set(key, recent);
    next();
  };
}

export {
  hashPassword,
  verifyPassword,
  signToken,
  signRefreshToken,
  verifyRefreshToken,
  signAdminToken,
  verifyAdminToken,
  normalizePhone,
  authRequired,
  rateLimit
};
