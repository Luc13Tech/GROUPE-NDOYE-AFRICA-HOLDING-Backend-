import cors from 'cors';
import express, { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';
import { ContactRequest, REQUEST_TYPES, SiteUser } from '../models/activity.js';
import { sanitizeInput } from '../middleware/sanitize.js';
import { isBot, trackView } from '../services/statsService.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { HttpError } from '../utils/httpError.js';
import { isPlainObject, isSafeString } from '../utils/safe.js';

/**
 * Envois du site public : pages vues (comptage anonyme), inscription express et demandes.
 * Seul le site (FRONTEND_ORIGIN) peut appeler ces adresses ; chaque adresse a sa propre limite.
 */
const router = Router();
const allowed = new Set([...env.origins, env.publicOrigin]);

router.use(
  cors({ origin: env.origins, methods: ['POST'], allowedHeaders: ['Content-Type'], credentials: false, maxAge: 600 })
);
router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') return next();
  const origin = req.get('origin');
  if (!origin || !allowed.has(origin)) return next(new HttpError(403, 'Origine non autorisée.'));
  return next();
});
router.use(express.json({ limit: '30kb' }), sanitizeInput);

const limit = (n, minutes, message) =>
  rateLimit({ windowMs: minutes * 60 * 1000, limit: n, standardHeaders: 'draft-7', legacyHeaders: false, message: { error: message } });
const trackLimiter = limit(240, 5, 'Trop de requêtes.');
const formLimiter = limit(15, 15, 'Trop d’envois. Réessayez dans quelques minutes.');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const clean = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const text = (v, max) => (typeof v === 'string' ? v.replace(/\r\n/g, '\n').trim().slice(0, max) : '');
const LANGS = ['fr', 'en', 'es', 'de', 'zh'];

function parseContact(raw) {
  const c = isPlainObject(raw) ? raw : {};
  const out = { name: clean(c.name, 120), email: clean(c.email, 200).toLowerCase(), phone: clean(c.phone, 40), country: clean(c.country, 80) };
  const issues = [];
  if (out.name.length < 2) issues.push({ path: 'name', message: 'Nom requis.' });
  if (!EMAIL_RE.test(out.email)) issues.push({ path: 'email', message: 'Adresse e-mail invalide.' });
  if (out.phone && !/^[+\d][\d\s().-]{5,}$/.test(out.phone)) issues.push({ path: 'phone', message: 'Numéro de téléphone invalide.' });
  if (![out.name, out.email, out.phone, out.country].every((s) => isSafeString(s, 300))) issues.push({ path: 'contact', message: 'Texte non autorisé.' });
  if (issues.length) throw new HttpError(400, 'Données invalides.', issues);
  return out;
}

// Champ piège : rempli uniquement par les robots.
const isTrap = (body) => isPlainObject(body) && typeof body.website === 'string' && body.website.trim() !== '';

/** Crée l'utilisateur s'il n'existe pas ; sinon met seulement à jour sa dernière activité (rien n'est écrasé). */
async function upsertUser(contact, lang, bumpRequests = false) {
  const now = new Date();
  const update = { $set: { lastSeenAt: now }, $setOnInsert: { ...contact, lang, consentAt: now, deletedAt: null } };
  if (bumpRequests) update.$inc = { requests: 1 };
  delete update.$setOnInsert.email;
  try {
    return await SiteUser.findOneAndUpdate({ email: contact.email }, update, { upsert: true, new: true, setDefaultsOnInsert: true });
  } catch (err) {
    if (err?.code === 11000) return SiteUser.findOneAndUpdate({ email: contact.email }, { $set: { lastSeenAt: now }, ...(bumpRequests ? { $inc: { requests: 1 } } : {}) }, { new: true });
    throw err;
  }
}

// Page vue
router.post(
  '/track',
  trackLimiter,
  asyncHandler(async (req, res) => {
    const b = isPlainObject(req.body) ? req.body : {};
    const vid = typeof b.vid === 'string' && /^[A-Za-z0-9-]{8,64}$/.test(b.vid) ? b.vid : '';
    const path = typeof b.path === 'string' && /^\/[A-Za-z0-9/_\-]{0,120}$/.test(b.path) ? b.path.replace(/\/+$/, '') || '/' : '';
    if (!vid || !path || isBot(req.get('user-agent'))) return res.status(204).end();
    await trackView({
      vid,
      path,
      ref: typeof b.ref === 'string' && b.ref.length <= 500 ? b.ref : '',
      lang: LANGS.includes(b.lang) ? b.lang : 'fr',
      tz: typeof b.tz === 'string' && b.tz.length <= 60 ? b.tz : '',
      w: Number(b.w) || 0,
    });
    return res.status(204).end();
  })
);

// Inscription express (sans mot de passe) : nom, e-mail, téléphone, pays et consentement.
router.post(
  '/visitors/register',
  formLimiter,
  asyncHandler(async (req, res) => {
    if (isTrap(req.body)) return res.json({ ok: true });
    if (req.body?.consent !== true) throw new HttpError(400, 'Le consentement est requis.');
    const contact = parseContact(req.body?.contact);
    const lang = LANGS.includes(req.body?.lang) ? req.body.lang : 'fr';
    await upsertUser(contact, lang);
    return res.json({ ok: true });
  })
);

// Demande envoyée depuis un formulaire du site.
router.post(
  '/requests',
  formLimiter,
  asyncHandler(async (req, res) => {
    const b = isPlainObject(req.body) ? req.body : {};
    if (isTrap(b)) return res.json({ ok: true, ref: '' });
    if (!REQUEST_TYPES.includes(b.type)) throw new HttpError(400, 'Type de demande inconnu.');
    const contact = parseContact(b.contact);
    const lang = LANGS.includes(b.lang) ? b.lang : 'fr';
    const fields = (Array.isArray(b.fields) ? b.fields : [])
      .slice(0, 20)
      .map((f) => ({ label: clean(f?.label, 80), value: text(f?.value, 1000) }))
      .filter((f) => f.label && f.value && isSafeString(f.label, 80) && isSafeString(f.value, 1000));
    const subject = clean(b.subject, 200);
    const message = text(b.message, 5000);
    if (![subject, message].every((s) => isSafeString(s, 5000))) throw new HttpError(400, 'Texte non autorisé.');
    if (!message && !fields.length) throw new HttpError(400, 'Message vide.');

    const user = await upsertUser(contact, lang, true);
    const d = new Date();
    const ref = `D${d.toISOString().slice(2, 10).replace(/-/g, '')}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    await ContactRequest.create({
      ref,
      type: b.type,
      subject,
      message,
      fields,
      contact,
      user: user?._id,
      page: typeof b.page === 'string' && /^\/[A-Za-z0-9/_\-]{0,120}$/.test(b.page) ? b.page : '',
      lang,
    });
    return res.status(201).json({ ok: true, ref });
  })
);

export default router;
