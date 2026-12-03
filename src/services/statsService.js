import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { ContactRequest, DayVisitor, REQUEST_STATUSES, REQUEST_TYPES, SiteUser, StatDay, Visitor } from '../models/activity.js';

/* ───────── Comptage des visites (anonyme) ───────── */

export const dayKey = (d = new Date()) => d.toISOString().slice(0, 10);

/** Empreinte de l'identifiant du navigateur : on ne garde jamais l'identifiant lui-même. */
const hashVisitor = (vid) => crypto.createHmac('sha256', env.jwtSecret || 'gnah').update(vid).digest('hex').slice(0, 40);

const BOT_RE = /bot|crawl|spider|slurp|headless|lighthouse|preview|facebookexternalhit|whatsapp\/|curl|wget|python|axios|node-fetch|monitor|uptime|render/i;
export const isBot = (ua = '') => !ua || BOT_RE.test(ua);

/** Provenance d'une visite d'après le site d'où vient le visiteur. */
export function sourceOf(ref = '') {
  let host = '';
  try {
    host = ref ? new URL(ref).hostname.replace(/^www\./, '').toLowerCase() : '';
  } catch {
    host = '';
  }
  if (!host) return 'Accès direct';
  const rules = [
    [/google\./, 'Google'],
    [/bing\.|yahoo\.|duckduckgo\.|ecosia\.|qwant\./, 'Autres moteurs'],
    [/facebook\.|fb\.|messenger\./, 'Facebook'],
    [/instagram\./, 'Instagram'],
    [/tiktok\./, 'TikTok'],
    [/whatsapp\.|wa\.me/, 'WhatsApp'],
    [/youtube\.|youtu\.be/, 'YouTube'],
    [/linkedin\.|lnkd\.in/, 'LinkedIn'],
    [/t\.co$|twitter\.|x\.com/, 'X (Twitter)'],
    [/groupendoyeafrica\.com$/, 'Accès direct'],
  ];
  for (const [re, label] of rules) if (re.test(host)) return label;
  return 'Autres sites';
}

/** Appareil d'après la largeur de l'écran. */
export function deviceOf(w) {
  const n = Number(w) || 0;
  if (!n) return 'Inconnu';
  if (n < 768) return 'Mobile';
  if (n < 1100) return 'Tablette';
  return 'Ordinateur';
}

// Pays estimé d'après le fuseau horaire du navigateur (aucune adresse IP n'est utilisée).
const TZ = {
  'Africa/Dakar': 'Sénégal', 'Africa/Abidjan': 'Côte d’Ivoire', 'Africa/Bamako': 'Mali', 'Africa/Conakry': 'Guinée',
  'Africa/Ouagadougou': 'Burkina Faso', 'Africa/Lome': 'Togo', 'Africa/Porto-Novo': 'Bénin', 'Africa/Lagos': 'Nigeria',
  'Africa/Accra': 'Ghana', 'Africa/Douala': 'Cameroun', 'Africa/Libreville': 'Gabon', 'Africa/Nouakchott': 'Mauritanie',
  'Africa/Banjul': 'Gambie', 'Africa/Bissau': 'Guinée-Bissau', 'Africa/Niamey': 'Niger', 'Africa/Freetown': 'Sierra Leone',
  'Africa/Monrovia': 'Liberia', 'Africa/Casablanca': 'Maroc', 'Africa/Algiers': 'Algérie', 'Africa/Tunis': 'Tunisie',
  'Africa/Cairo': 'Égypte', 'Africa/Kinshasa': 'RD Congo', 'Africa/Lubumbashi': 'RD Congo', 'Africa/Brazzaville': 'Congo',
  'Africa/Ndjamena': 'Tchad', 'Africa/Bangui': 'Centrafrique', 'Africa/Malabo': 'Guinée équatoriale', 'Africa/Johannesburg': 'Afrique du Sud',
  'Africa/Nairobi': 'Kenya', 'Africa/Addis_Ababa': 'Éthiopie', 'Africa/Kigali': 'Rwanda', 'Africa/Dar_es_Salaam': 'Tanzanie',
  'Atlantic/Cape_Verde': 'Cap-Vert', 'Europe/Paris': 'France', 'Europe/Brussels': 'Belgique', 'Europe/Luxembourg': 'Luxembourg',
  'Europe/Zurich': 'Suisse', 'Europe/Madrid': 'Espagne', 'Europe/Rome': 'Italie', 'Europe/Berlin': 'Allemagne', 'Europe/Lisbon': 'Portugal',
  'Europe/London': 'Royaume-Uni', 'Europe/Amsterdam': 'Pays-Bas', 'Europe/Istanbul': 'Turquie', 'Europe/Moscow': 'Russie',
  'America/New_York': 'États-Unis', 'America/Chicago': 'États-Unis', 'America/Denver': 'États-Unis', 'America/Los_Angeles': 'États-Unis',
  'America/Phoenix': 'États-Unis', 'America/Detroit': 'États-Unis', 'America/Toronto': 'Canada', 'America/Montreal': 'Canada',
  'America/Vancouver': 'Canada', 'America/Sao_Paulo': 'Brésil', 'Asia/Shanghai': 'Chine', 'Asia/Hong_Kong': 'Chine',
  'Asia/Kolkata': 'Inde', 'Asia/Calcutta': 'Inde', 'Asia/Dubai': 'Émirats arabes unis', 'Asia/Riyadh': 'Arabie saoudite',
  'Asia/Qatar': 'Qatar', 'Asia/Kuala_Lumpur': 'Malaisie', 'Asia/Tokyo': 'Japon', 'Asia/Seoul': 'Corée du Sud',
};
export function countryOf(tz = '') {
  if (TZ[tz]) return TZ[tz];
  const zone = String(tz).split('/')[0];
  const region = { Africa: 'Afrique', Europe: 'Europe', America: 'Amériques', Asia: 'Asie', Australia: 'Océanie', Pacific: 'Océanie', Atlantic: 'Atlantique', Indian: 'Océan Indien' }[zone];
  return region ? `Autre (${region})` : 'Inconnu';
}

const LANG_LABEL = { fr: 'Français', en: 'English', es: 'Español', de: 'Deutsch', zh: '中文' };
// Clé MongoDB sûre pour un compteur (pas de « . » ni de « $ »).
const k = (s) => String(s || 'Inconnu').replace(/[.$]/g, '·').slice(0, 80);

/** Enregistre une page vue. */
export async function trackView({ vid, path, ref, lang, tz, w }, now = new Date()) {
  const day = dayKey(now);
  const v = hashVisitor(vid);
  const inc = { views: 1, [`pages.${k(path)}`]: 1 };

  let firstToday = false;
  try {
    await DayVisitor.create({ day, v });
    firstToday = true;
  } catch (err) {
    if (err?.code !== 11000) throw err;
  }
  if (firstToday) {
    const prev = await Visitor.findOneAndUpdate(
      { _id: v },
      { $set: { lastSeen: now }, $setOnInsert: { firstSeen: now }, $inc: { days: 1 } },
      { upsert: true, new: false }
    );
    inc.visitors = 1;
    if (!prev) inc.newVisitors = 1;
    Object.assign(inc, {
      [`sources.${k(sourceOf(ref))}`]: 1,
      [`devices.${k(deviceOf(w))}`]: 1,
      [`langs.${k(LANG_LABEL[lang] || 'Français')}`]: 1,
      [`countries.${k(countryOf(tz))}`]: 1,
    });
  } else {
    await Visitor.updateOne({ _id: v }, { $set: { lastSeen: now } });
  }
  await StatDay.updateOne({ _id: day }, { $inc: inc }, { upsert: true });
}

/* ───────── Tableau de bord ───────── */

const addInto = (acc, obj) => {
  for (const [key, n] of Object.entries(obj || {})) acc[key] = (acc[key] || 0) + (Number(n) || 0);
  return acc;
};
const top = (obj, n = 8) =>
  Object.entries(obj)
    .sort((a, b) => b[1] - a[1])
    .slice(0, n)
    .map(([label, value]) => ({ label, value }));

/** Statistiques sur `days` jours (série jour par jour, répartitions, utilisateurs et demandes). */
export async function getStats(days = 30) {
  const now = new Date();
  const span = Math.min(Math.max(Number(days) || 30, 7), 365);
  const keys = Array.from({ length: span }, (_, i) => dayKey(new Date(now.getTime() - (span - 1 - i) * 86400000)));
  const since = new Date(now.getTime() - (span - 1) * 86400000);
  const T = mongoose.trusted; // opérateurs écrits par le serveur (sanitizeFilter)
  since.setUTCHours(0, 0, 0, 0);

  const [statDocs, totalVisitors, online, returning, firstDay] = await Promise.all([
    StatDay.find({ _id: T({ $gte: keys[0] }) }).lean(),
    Visitor.estimatedDocumentCount(),
    Visitor.countDocuments({ lastSeen: T({ $gte: new Date(now.getTime() - 5 * 60000) }) }),
    Visitor.countDocuments({ days: T({ $gte: 2 }) }),
    StatDay.findOne().sort({ _id: 1 }).select('_id').lean(),
  ]);
  const byDay = Object.fromEntries(statDocs.map((d) => [d._id, d]));
  const series = keys.map((day) => ({ day, visitors: byDay[day]?.visitors || 0, views: byDay[day]?.views || 0 }));
  const sum = (from, field) => series.slice(-from).reduce((a, d) => a + d[field], 0);
  const merged = { pages: {}, sources: {}, devices: {}, langs: {}, countries: {} };
  let newVisitors = 0;
  for (const d of statDocs) {
    for (const f of Object.keys(merged)) addInto(merged[f], d[f]);
    newVisitors += d.newVisitors || 0;
  }
  const [allViews] = await StatDay.aggregate([{ $group: { _id: null, views: { $sum: '$views' } } }]);

  // Utilisateurs et demandes
  const live = { deletedAt: null };
  const [usersTotal, usersNew, userDays, reqTotal, reqNew, reqByType, reqByStatus, reqDays, latestRequests] = await Promise.all([
    SiteUser.countDocuments(live),
    SiteUser.countDocuments({ ...live, createdAt: T({ $gte: since }) }),
    SiteUser.aggregate([{ $match: { ...live, createdAt: { $gte: since } } }, { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } }, n: { $sum: 1 } } }]),
    ContactRequest.countDocuments(live),
    ContactRequest.countDocuments({ ...live, status: 'nouveau' }),
    ContactRequest.aggregate([{ $match: live }, { $group: { _id: '$type', n: { $sum: 1 } } }]),
    ContactRequest.aggregate([{ $match: live }, { $group: { _id: '$status', n: { $sum: 1 } } }]),
    ContactRequest.aggregate([{ $match: { ...live, createdAt: { $gte: since } } }, { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } }, n: { $sum: 1 } } }]),
    ContactRequest.find(live).sort({ createdAt: -1 }).limit(6).select('ref type subject contact status createdAt'),
  ]);
  const perDay = (rows) => {
    const m = Object.fromEntries(rows.map((r) => [r._id, r.n]));
    return keys.map((day) => ({ day, n: m[day] || 0 }));
  };
  const asMap = (rows, allowed) => Object.fromEntries(allowed.map((x) => [x, rows.find((r) => r._id === x)?.n || 0]));

  return {
    days: span,
    since: firstDay?._id || null,
    visitors: {
      today: series[series.length - 1].visitors,
      week: sum(7, 'visitors'),
      period: sum(span, 'visitors'),
      total: totalVisitors,
      online,
      returning,
      newInPeriod: newVisitors,
      viewsToday: series[series.length - 1].views,
      viewsPeriod: sum(span, 'views'),
      viewsTotal: allViews?.views || 0,
    },
    series,
    topPages: top(merged.pages, 10),
    sources: top(merged.sources),
    devices: top(merged.devices),
    langs: top(merged.langs),
    countries: top(merged.countries, 10),
    users: { total: usersTotal, newInPeriod: usersNew, series: perDay(userDays) },
    requests: {
      total: reqTotal,
      new: reqNew,
      byType: asMap(reqByType, REQUEST_TYPES),
      byStatus: asMap(reqByStatus, REQUEST_STATUSES),
      series: perDay(reqDays),
      latest: latestRequests,
    },
  };
}
