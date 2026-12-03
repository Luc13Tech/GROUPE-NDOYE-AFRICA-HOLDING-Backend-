import mongoose from 'mongoose';

/**
 * Activité du site public : visiteurs (comptage anonyme), utilisateurs inscrits et demandes.
 * Aucune adresse IP n'est enregistrée ; un visiteur n'est connu que par l'empreinte (hachée)
 * d'un identifiant aléatoire créé par son navigateur.
 */
const opts = { versionKey: false };

// Un document par navigateur : première et dernière visite.
const visitorSchema = new mongoose.Schema(
  {
    _id: { type: String, maxlength: 64 }, // empreinte SHA-256 de l'identifiant du navigateur
    firstSeen: { type: Date, required: true, index: true },
    lastSeen: { type: Date, required: true, index: true },
    days: { type: Number, default: 1 },
  },
  opts
);
export const Visitor = mongoose.model('Visitor', visitorSchema);

// Présence d'un visiteur un jour donné (comptage des visiteurs uniques par jour).
const dayVisitorSchema = new mongoose.Schema(
  {
    day: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    v: { type: String, required: true, maxlength: 64 },
    at: { type: Date, default: Date.now, expires: 60 * 60 * 24 * 400 }, // effacé automatiquement après 400 jours
  },
  opts
);
dayVisitorSchema.index({ day: 1, v: 1 }, { unique: true });
export const DayVisitor = mongoose.model('DayVisitor', dayVisitorSchema);

// Totaux d'une journée (heure de Dakar = UTC).
const statDaySchema = new mongoose.Schema(
  {
    _id: { type: String, match: /^\d{4}-\d{2}-\d{2}$/ }, // AAAA-MM-JJ
    views: { type: Number, default: 0 },
    visitors: { type: Number, default: 0 },
    newVisitors: { type: Number, default: 0 },
    pages: { type: mongoose.Schema.Types.Mixed, default: {} },
    sources: { type: mongoose.Schema.Types.Mixed, default: {} },
    devices: { type: mongoose.Schema.Types.Mixed, default: {} },
    langs: { type: mongoose.Schema.Types.Mixed, default: {} },
    countries: { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  { ...opts, minimize: false }
);
export const StatDay = mongoose.model('StatDay', statDaySchema);

const str = (max, extra = {}) => ({ type: String, trim: true, maxlength: max, default: '', ...extra });

// Utilisateur inscrit (inscription express : sans mot de passe).
const siteUserSchema = new mongoose.Schema(
  {
    name: str(120, { required: true }),
    email: str(200, { required: true, lowercase: true, unique: true }),
    phone: str(40),
    country: str(80),
    lang: str(5),
    consentAt: { type: Date, required: true },
    lastSeenAt: { type: Date, default: Date.now },
    requests: { type: Number, default: 0 },
    // Espace client : connexion par code à 6 chiffres envoyé par e-mail (le code n'est gardé qu'haché).
    verifiedAt: { type: Date, default: null }, // première connexion réussie = adresse e-mail confirmée
    lastLoginAt: { type: Date, default: null },
    logins: { type: Number, default: 0 },
    tokenVersion: { type: Number, default: 0 }, // incrémenté pour fermer toutes les sessions
    loginCode: {
      hash: { type: String, default: '', select: false },
      expiresAt: { type: Date, default: null, select: false },
      tries: { type: Number, default: 0, select: false },
      sentAt: { type: Date, default: null, select: false },
    },
    deletedAt: { type: Date, default: null, index: true },
  },
  { ...opts, timestamps: true }
);
siteUserSchema.set('toJSON', { transform: (_d, r) => { r.id = String(r._id); delete r._id; delete r.loginCode; delete r.tokenVersion; return r; } });
export const SiteUser = mongoose.model('SiteUser', siteUserSchema);

export const REQUEST_TYPES = ['contact', 'services', 'projets', 'collaboration', 'investisseurs'];
export const REQUEST_STATUSES = ['nouveau', 'en_cours', 'traite'];

// Demande envoyée depuis un formulaire du site, avec les coordonnées de l'utilisateur au moment de l'envoi.
const requestSchema = new mongoose.Schema(
  {
    ref: str(24, { required: true, unique: true }),
    type: { type: String, enum: REQUEST_TYPES, required: true, index: true },
    subject: str(200),
    message: str(5000),
    fields: [{ _id: false, label: str(80), value: str(1000) }],
    contact: {
      name: str(120),
      email: str(200),
      phone: str(40),
      country: str(80),
    },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'SiteUser', index: true },
    page: str(200),
    lang: str(5),
    status: { type: String, enum: REQUEST_STATUSES, default: 'nouveau', index: true },
    notes: str(3000),
    repliedAt: { type: Date, default: null },
    deletedAt: { type: Date, default: null, index: true },
  },
  { ...opts, timestamps: true }
);
requestSchema.set('toJSON', { transform: (_d, r) => { r.id = String(r._id); delete r._id; return r; } });
export const ContactRequest = mongoose.model('ContactRequest', requestSchema);
