import mongoose from 'mongoose';
import { Video } from '../models/Video.js';
import { invalidateContentCache } from './contentService.js';
import { record } from './historyService.js';

/**
 * Anciennes vidéos « lien externe » (liens inutilisables) : mises à la corbeille,
 * comme le demande la nouvelle gestion des vidéos par fichier. Rien n'est effacé :
 * elles restent restaurables depuis la rubrique « Corbeille » de l'administration.
 */
export async function retireLinkVideos({ log = console.log } = {}) {
  // mongoose.trusted : opérateurs écrits par le serveur (sinon neutralisés par sanitizeFilter).
  const legacy = await Video.find({ deletedAt: null, $or: [{ video: mongoose.trusted({ $exists: false }) }, { video: null }, { video: '' }] });
  for (const doc of legacy) {
    await record({ target: 'videos', docId: doc._id, action: 'delete', label: doc.fr?.title || 'Ancienne vidéo (lien)', before: doc.toObject(), by: 'mise à jour : vidéos par fichier' });
    await Video.updateOne({ _id: doc._id }, { $set: { deletedAt: new Date() } });
  }
  if (legacy.length) {
    invalidateContentCache();
    log(`[vidéos] ${legacy.length} ancienne(s) vidéo(s) à lien mise(s) à la corbeille.`);
  }
  return legacy.length;
}
