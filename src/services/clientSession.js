import jwt from 'jsonwebtoken';
import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { env } from '../config/env.js';
import { SiteUser } from '../models/activity.js';

/**
 * Session de l'espace client du site (distincte de l'administration) :
 * cookie httpOnly posé par l'API, envoyé par le site (même site : groupendoyeafrica.com).
 * Le jeton est signé avec une clé dérivée : il ne peut jamais ouvrir l'administration.
 */
export const CLIENT_DAYS = 30;
export const CLIENT_COOKIE = env.isProd ? '__Host-gnah_client' : 'gnah_client';
const KEY = () => `${env.jwtSecret}:espace-client`;

const cookieOptions = () => ({ httpOnly: true, secure: env.isProd, sameSite: 'lax', path: '/' });

export function setClientCookie(res, user) {
  const token = jwt.sign({ sub: String(user._id), tv: user.tokenVersion || 0, aud: 'client' }, KEY(), { algorithm: 'HS256', expiresIn: `${CLIENT_DAYS}d` });
  res.cookie(CLIENT_COOKIE, token, { ...cookieOptions(), maxAge: CLIENT_DAYS * 86400 * 1000 });
}

export function clearClientCookie(res) {
  res.clearCookie(CLIENT_COOKIE, cookieOptions());
}

/** Utilisateur connecté (ou null) d'après le cookie. */
export async function readClient(req) {
  const token = req.cookies?.[CLIENT_COOKIE];
  if (!token) return null;
  try {
    const p = jwt.verify(token, KEY(), { algorithms: ['HS256'], audience: 'client' });
    const user = await SiteUser.findById(p.sub);
    if (!user || user.deletedAt || (user.tokenVersion || 0) !== p.tv) return null;
    return user;
  } catch {
    return null;
  }
}

export const CODE_MINUTES = 10;
export const CODE_MAX_TRIES = 5;
export const CODE_RESEND_SECONDS = 45;

export const newCode = () => String(randomInt(0, 1000000)).padStart(6, '0');
export const hashCode = (userId, code) => createHmac('sha256', KEY()).update(`${userId}:${code}`).digest('hex');
export function sameHash(a, b) {
  const A = Buffer.from(String(a));
  const B = Buffer.from(String(b));
  return A.length === B.length && A.length > 0 && timingSafeEqual(A, B);
}
