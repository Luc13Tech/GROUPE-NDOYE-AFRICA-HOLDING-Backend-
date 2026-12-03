import { Router } from 'express';
import mongoose from 'mongoose';
import { ContactRequest, REQUEST_STATUSES, REQUEST_TYPES, SiteUser } from '../models/activity.js';
import { record } from '../services/historyService.js';
import { getStats } from '../services/statsService.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { HttpError } from '../utils/httpError.js';
import { isPlainObject, isSafeString } from '../utils/safe.js';

/** Administration : statistiques, demandes reçues et utilisateurs inscrits. */
const router = Router();
const ID_RE = /^[a-f0-9]{24}$/i;
const PAGE = 25;
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const qstr = (v, max = 80) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const pageOf = (v) => Math.max(1, Math.min(10000, Number.parseInt(v, 10) || 1));

router.param('id', (_req, _res, next, id) => (ID_RE.test(id) ? next() : next(new HttpError(400, 'Identifiant invalide.'))));

// Statistiques du site (visiteurs, pages, provenance…) et activité (utilisateurs, demandes).
router.get(
  '/stats',
  asyncHandler(async (req, res) => {
    const days = [7, 30, 90, 365].includes(Number(req.query.days)) ? Number(req.query.days) : 30;
    res.json(await getStats(days));
  })
);

// ───────── Demandes ─────────
router.get(
  '/requests',
  asyncHandler(async (req, res) => {
    const filter = { deletedAt: req.query.trash === '1' ? mongoose.trusted({ $ne: null }) : null };
    if (REQUEST_TYPES.includes(req.query.type)) filter.type = req.query.type;
    if (REQUEST_STATUSES.includes(req.query.status)) filter.status = req.query.status;
    const q = qstr(req.query.q);
    if (q) {
      const re = new RegExp(escapeRe(q), 'i');
      filter.$or = mongoose.trusted([{ ref: re }, { subject: re }, { message: re }, { 'contact.name': re }, { 'contact.email': re }, { 'contact.phone': re }]);
    }
    const page = pageOf(req.query.page);
    const [items, total, counts] = await Promise.all([
      ContactRequest.find(filter).sort({ createdAt: -1 }).skip((page - 1) * PAGE).limit(PAGE),
      ContactRequest.countDocuments(filter),
      ContactRequest.aggregate([{ $match: { deletedAt: null } }, { $group: { _id: '$status', n: { $sum: 1 } } }]),
    ]);
    res.json({ items, total, page, pages: Math.max(1, Math.ceil(total / PAGE)), byStatus: Object.fromEntries(counts.map((c) => [c._id, c.n])) });
  })
);

router.get(
  '/requests/:id',
  asyncHandler(async (req, res) => {
    const doc = await ContactRequest.findById(req.params.id);
    if (!doc) throw new HttpError(404, 'Demande introuvable.');
    const others = doc.user ? await ContactRequest.countDocuments({ user: doc.user, deletedAt: null }) : 1;
    res.json({ ...doc.toJSON(), userRequests: others });
  })
);

router.patch(
  '/requests/:id',
  asyncHandler(async (req, res) => {
    const b = isPlainObject(req.body) ? req.body : {};
    const set = {};
    if (b.status !== undefined) {
      if (!REQUEST_STATUSES.includes(b.status)) throw new HttpError(400, 'Statut inconnu.');
      set.status = b.status;
    }
    if (b.notes !== undefined) {
      if (typeof b.notes !== 'string' || !isSafeString(b.notes, 3000)) throw new HttpError(400, 'Notes invalides.');
      set.notes = b.notes.trim();
    }
    if (b.replied === true) set.repliedAt = new Date();
    const doc = await ContactRequest.findByIdAndUpdate(req.params.id, { $set: set }, { new: true, runValidators: true });
    if (!doc) throw new HttpError(404, 'Demande introuvable.');
    res.json(doc);
  })
);

// Corbeille (rien n'est effacé définitivement).
router.delete(
  '/requests/:id',
  asyncHandler(async (req, res) => {
    const doc = await ContactRequest.findById(req.params.id);
    if (!doc) throw new HttpError(404, 'Demande introuvable.');
    if (!doc.deletedAt) {
      await record({ target: 'requests', docId: doc._id, action: 'delete', label: `Demande ${doc.ref}`, before: null, by: req.admin?.email });
      doc.deletedAt = new Date();
      await doc.save();
    }
    res.json(doc);
  })
);
router.post(
  '/requests/:id/restore',
  asyncHandler(async (req, res) => {
    const doc = await ContactRequest.findByIdAndUpdate(req.params.id, { $set: { deletedAt: null } }, { new: true });
    if (!doc) throw new HttpError(404, 'Demande introuvable.');
    await record({ target: 'requests', docId: doc._id, action: 'restore', label: `Demande ${doc.ref}`, before: null, by: req.admin?.email });
    res.json(doc);
  })
);

// ───────── Utilisateurs inscrits ─────────
const userFilter = (q) => {
  const filter = { deletedAt: null };
  if (q) {
    const re = new RegExp(escapeRe(q), 'i');
    filter.$or = mongoose.trusted([{ name: re }, { email: re }, { phone: re }, { country: re }]);
  }
  return filter;
};

router.get(
  '/users',
  asyncHandler(async (req, res) => {
    const filter = userFilter(qstr(req.query.q));
    const page = pageOf(req.query.page);
    const [items, total, verified] = await Promise.all([
      SiteUser.find(filter).sort({ createdAt: -1 }).skip((page - 1) * PAGE).limit(PAGE),
      SiteUser.countDocuments(filter),
      SiteUser.countDocuments({ deletedAt: null, verifiedAt: mongoose.trusted({ $ne: null }) }),
    ]);
    res.json({ items, total, verified, page, pages: Math.max(1, Math.ceil(total / PAGE)) });
  })
);

// Export de la liste (CSV lisible par Excel).
router.get(
  '/users/export.csv',
  asyncHandler(async (_req, res) => {
    const users = await SiteUser.find({ deletedAt: null }).sort({ createdAt: -1 }).lean();
    const cell = (v) => {
      let s = String(v ?? '');
      if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // pas de formule exécutée à l'ouverture dans Excel
      return `"${s.replace(/"/g, '""')}"`;
    };
    const date = (d) => (d ? new Date(d).toISOString().slice(0, 10) : '');
    const rows = [['Nom', 'E-mail', 'Téléphone', 'Pays', 'Langue', 'Demandes', 'Inscrit le', 'Dernière activité', 'Espace client activé le', 'Dernière connexion']]
      .concat(users.map((u) => [u.name, u.email, u.phone, u.country, u.lang, u.requests, date(u.createdAt), date(u.lastSeenAt), date(u.verifiedAt), date(u.lastLoginAt)]))
      .map((r) => r.map(cell).join(';'))
      .join('\r\n');
    res.set('Content-Type', 'text/csv; charset=utf-8');
    res.set('Content-Disposition', `attachment; filename="utilisateurs-gnah-${new Date().toISOString().slice(0, 10)}.csv"`);
    res.send(`﻿${rows}`);
  })
);

router.get(
  '/users/:id',
  asyncHandler(async (req, res) => {
    const user = await SiteUser.findById(req.params.id);
    if (!user) throw new HttpError(404, 'Utilisateur introuvable.');
    const requests = await ContactRequest.find({ user: user._id, deletedAt: null }).sort({ createdAt: -1 }).limit(100).select('ref type subject status createdAt');
    res.json({ ...user.toJSON(), list: requests });
  })
);

export default router;
