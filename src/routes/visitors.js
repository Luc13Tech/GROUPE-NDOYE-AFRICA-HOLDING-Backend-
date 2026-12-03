import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';
import { ContactRequest, REQUEST_TYPES, SiteUser } from '../models/activity.js';
import { sanitizeInput } from '../middleware/sanitize.js';
import {
  CODE_MAX_TRIES,
  CODE_MINUTES,
  CODE_RESEND_SECONDS,
  clearClientCookie,
  hashCode,
  newCode,
  readClient,
  sameHash,
  setClientCookie,
} from '../services/clientSession.js';
import { mailEnabled, sendLoginCode } from '../services/mailer.js';
import { isBot, trackView } from '../services/statsService.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { HttpError } from '../utils/httpError.js';
import { isPlainObject, isSafeString } from '../utils/safe.js';

/**
 * Envois du site public : pages vues (comptage anonyme), inscription, demandes et espace client
 * (connexion par code e-mail). Seul le site (FRONTEND_ORIGIN) peut appeler ces adresses ;
 * chaque adresse a sa propre limite.
 */
const router = Router();
const allowed = new Set([...env.origins, env.publicOrigin]);

router.use(
  cors({
    origin: env.origins,
    methods: ['GET', 'POST', 'PATCH'],
    allowedHeaders: ['Content-Type'],
    credentials: true, // cookie de l'espace client
    maxAge: 600,
  })
);
router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') return next();
  const origin = req.get('origin');
  // Les lectures (GET) de l'espace client viennent aussi du site : même contrôle d'origine.
  if (!origin || !allowed.has(origin)) return next(new HttpError(403, 'Origine non autorisée.'));
  return next();
});
router.use(express.json({ limit: '30kb' }), cookieParser(), sanitizeInput);

const limit = (n, minutes, message) =>
  rateLimit({ windowMs: minutes * 60 * 1000, limit: n, standardHeaders: 'draft-7', legacyHeaders: false, message: { error: message } });
const trackLimiter = limit(240, 5, 'Trop de requêtes.');
const formLimiter = limit(15, 15, 'Trop d’envois. Réessayez dans quelques minutes.');
const codeLimiter = limit(8, 15, 'Trop de codes demandés. Réessayez dans quelques minutes.');
const verifyLimiter = limit(20, 15, 'Trop d’essais. Réessayez dans quelques minutes.');
const accountLimiter = limit(120, 15, 'Trop de requêtes.');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const clean = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const text = (v, max) => (typeof v === 'string' ? v.replace(/\r\n/g, '\n').trim().slice(0, max) : '');
const LANGS = ['fr', 'en', 'es', 'de', 'zh'];
const langOf = (v) => (LANGS.includes(v) ? v : 'fr');

function parseContact(raw, { partial = false } = {}) {
  const c = isPlainObject(raw) ? raw : {};
  const out = { name: clean(c.name, 120), email: clean(c.email, 200).toLowerCase(), phone: clean(c.phone, 40), country: clean(c.country, 80) };
  const issues = [];
  if (out.name.length < 2) issues.push({ path: 'name', message: 'Nom requis.' });
  if (!partial && !EMAIL_RE.test(out.email)) issues.push({ path: 'email', message: 'Adresse e-mail invalide.' });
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

/** Profil renvoyé au site (jamais le code ni les données internes). */
const profileOf = (u) => ({
  name: u.name,
  email: u.email,
  phone: u.phone || '',
  country: u.country || '',
  lang: u.lang || 'fr',
  since: u.createdAt,
  verified: Boolean(u.verifiedAt),
});

/** Génère et envoie un code de connexion (sauf si un code vient d'être envoyé). */
async function issueCode(userId, lang) {
  const user = await SiteUser.findById(userId).select('+loginCode.sentAt');
  if (!user || user.deletedAt) return false;
  const sentAt = user.loginCode?.sentAt;
  if (sentAt && Date.now() - sentAt.getTime() < CODE_RESEND_SECONDS * 1000) return true; // code encore récent
  const code = newCode();
  await SiteUser.updateOne(
    { _id: user._id },
    { $set: { 'loginCode.hash': hashCode(user._id, code), 'loginCode.expiresAt': new Date(Date.now() + CODE_MINUTES * 60000), 'loginCode.tries': 0, 'loginCode.sentAt': new Date() } }
  );
  try {
    await sendLoginCode({ to: user.email, name: user.name, code, lang });
  } catch (err) {
    await SiteUser.updateOne({ _id: user._id }, { $set: { 'loginCode.sentAt': null } });
    console.error('[mail] envoi du code impossible :', err.message);
    throw new HttpError(502, 'L’e-mail n’a pas pu être envoyé. Réessayez dans un instant.');
  }
  return true;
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
      lang: langOf(b.lang),
      tz: typeof b.tz === 'string' && b.tz.length <= 60 ? b.tz : '',
      w: Number(b.w) || 0,
    });
    return res.status(204).end();
  })
);

// Inscription (sans mot de passe) : nom, e-mail, téléphone, pays et consentement.
// Si l'envoi d'e-mails est configuré, un code est envoyé pour ouvrir l'espace client.
const register = asyncHandler(async (req, res) => {
  if (isTrap(req.body)) return res.json({ ok: true, codeSent: false });
  if (req.body?.consent !== true) throw new HttpError(400, 'Le consentement est requis.');
  const contact = parseContact(req.body?.contact);
  const lang = langOf(req.body?.lang);
  const user = await upsertUser(contact, lang);
  let codeSent = false;
  if (req.body?.sendCode !== false && mailEnabled() && user) {
    try {
      codeSent = await issueCode(user._id, lang);
    } catch {
      codeSent = false; // l'inscription reste valable même si l'e-mail échoue
    }
  }
  return res.json({ ok: true, codeSent });
});
router.post('/visitors/register', formLimiter, register);
router.post('/client/register', formLimiter, register);

// Demande d'un code de connexion. Réponse identique que le compte existe ou non (pas de fuite d'adresses).
router.post(
  '/client/code',
  codeLimiter,
  asyncHandler(async (req, res) => {
    const email = clean(req.body?.email, 200).toLowerCase();
    if (!EMAIL_RE.test(email)) throw new HttpError(400, 'Adresse e-mail invalide.');
    if (!mailEnabled()) throw new HttpError(503, 'La connexion par e-mail n’est pas encore activée.');
    const user = await SiteUser.findOne({ email, deletedAt: null }).select('_id');
    if (user) await issueCode(user._id, langOf(req.body?.lang));
    return res.json({ ok: true });
  })
);

// Vérification du code : ouvre la session de l'espace client.
router.post(
  '/client/verify',
  verifyLimiter,
  asyncHandler(async (req, res) => {
    const email = clean(req.body?.email, 200).toLowerCase();
    const code = clean(req.body?.code, 12).replace(/\D/g, '');
    const bad = () => new HttpError(400, 'Code incorrect ou expiré.');
    if (!EMAIL_RE.test(email) || code.length !== 6) throw bad();
    const user = await SiteUser.findOne({ email, deletedAt: null }).select('+loginCode.hash +loginCode.expiresAt +loginCode.tries');
    const lc = user?.loginCode;
    if (!user || !lc?.hash || !lc.expiresAt || lc.expiresAt.getTime() < Date.now() || (lc.tries || 0) >= CODE_MAX_TRIES) throw bad();
    if (!sameHash(hashCode(user._id, code), lc.hash)) {
      await SiteUser.updateOne({ _id: user._id }, { $inc: { 'loginCode.tries': 1 } });
      throw bad();
    }
    const now = new Date();
    const updated = await SiteUser.findOneAndUpdate(
      { _id: user._id },
      {
        $set: { lastLoginAt: now, lastSeenAt: now, verifiedAt: user.verifiedAt || now, 'loginCode.hash': '', 'loginCode.expiresAt': null, 'loginCode.tries': 0 },
        $inc: { logins: 1 },
      },
      { new: true }
    );
    setClientCookie(res, updated);
    return res.json({ ok: true, user: profileOf(updated) });
  })
);

const requireClient = asyncHandler(async (req, _res, next) => {
  const user = await readClient(req);
  if (!user) throw new HttpError(401, 'Connexion requise.');
  req.client = user;
  next();
});

// Mon espace : profil et demandes.
router.get(
  '/client/me',
  accountLimiter,
  asyncHandler(async (req, res) => {
    const user = await readClient(req);
    if (!user) return res.json({ user: null });
    const requests = await ContactRequest.find({ user: user._id, deletedAt: null })
      .sort({ createdAt: -1 })
      .limit(100)
      .select('ref type subject status createdAt repliedAt');
    return res.json({
      user: profileOf(user),
      mailEnabled: mailEnabled(),
      requests: requests.map((r) => ({ ref: r.ref, type: r.type, subject: r.subject, status: r.status, createdAt: r.createdAt, repliedAt: r.repliedAt })),
    });
  })
);

router.patch(
  '/client/me',
  accountLimiter,
  requireClient,
  asyncHandler(async (req, res) => {
    const c = parseContact({ ...req.body, email: req.client.email }, { partial: true });
    const set = { name: c.name, phone: c.phone, country: c.country, lastSeenAt: new Date() };
    if (LANGS.includes(req.body?.lang)) set.lang = req.body.lang;
    const user = await SiteUser.findByIdAndUpdate(req.client._id, { $set: set }, { new: true });
    return res.json({ ok: true, user: profileOf(user) });
  })
);

router.post('/client/logout', accountLimiter, (req, res) => {
  clearClientCookie(res);
  res.json({ ok: true });
});

// Demande envoyée depuis un formulaire du site.
router.post(
  '/requests',
  formLimiter,
  asyncHandler(async (req, res) => {
    const b = isPlainObject(req.body) ? req.body : {};
    if (isTrap(b)) return res.json({ ok: true, ref: '' });
    if (!REQUEST_TYPES.includes(b.type)) throw new HttpError(400, 'Type de demande inconnu.');
    const lang = langOf(b.lang);
    const fields = (Array.isArray(b.fields) ? b.fields : [])
      .slice(0, 20)
      .map((f) => ({ label: clean(f?.label, 80), value: text(f?.value, 1000) }))
      .filter((f) => f.label && f.value && isSafeString(f.label, 80) && isSafeString(f.value, 1000));
    const subject = clean(b.subject, 200);
    const message = text(b.message, 5000);
    if (![subject, message].every((s) => isSafeString(s, 5000))) throw new HttpError(400, 'Texte non autorisé.');
    if (!message && !fields.length) throw new HttpError(400, 'Message vide.');

    // Client connecté : la demande est rattachée à son compte, avec ses coordonnées.
    const client = await readClient(req);
    let user;
    let contact;
    if (client) {
      const sent = isPlainObject(b.contact) ? b.contact : {};
      contact = {
        name: client.name,
        email: client.email,
        phone: client.phone || (typeof sent.phone === 'string' && /^[+\d][\d\s().-]{5,40}$/.test(sent.phone.trim()) ? sent.phone.trim() : ''),
        country: client.country || clean(sent.country, 80),
      };
      user = await SiteUser.findByIdAndUpdate(client._id, { $set: { lastSeenAt: new Date() }, $inc: { requests: 1 } }, { new: true });
    } else {
      contact = parseContact(b.contact);
      user = await upsertUser(contact, lang, true);
    }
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
