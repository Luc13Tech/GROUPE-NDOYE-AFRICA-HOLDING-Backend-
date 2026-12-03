import { Router } from 'express';
import cloudinary from '../config/cloudinary.js';
import { env } from '../config/env.js';
import { UPLOAD_FOLDERS, parseSignRequest } from '../utils/validators.js';

const router = Router();
const ALLOWED_FORMATS = 'jpg,jpeg,png,webp,avif';
const MAX_BYTES = 8 * 1024 * 1024;
const VIDEO_FORMATS = 'mp4,mov,webm,m4v';
// Limite d'un fichier vidéo (forfait gratuit Cloudinary : 100 Mo). Réglable dans Render : VIDEO_MAX_MB.
const VIDEO_MAX_BYTES = Math.min(Number(process.env.VIDEO_MAX_MB) || 100, 2000) * 1024 * 1024;
// Version légère préparée par Cloudinary dès l'envoi (lecture fluide sur le site, y compris sur mobile).
export const VIDEO_EAGER = 'c_limit,w_1920,q_auto/mp4';

/**
 * Signature d'envoi Cloudinary. Le navigateur envoie ensuite l'image directement à Cloudinary
 * (le serveur Render ne transporte pas les fichiers) avec exactement ces paramètres :
 * file, api_key, timestamp, signature, folder, allowed_formats.
 */
router.post('/sign', (req, res) => {
  const { folder, kind } = parseSignRequest(req.body);
  const timestamp = Math.round(Date.now() / 1000);
  if (kind === 'video') {
    // Vidéo : envoi direct navigateur → Cloudinary, par morceaux, avec ces paramètres signés.
    const vparams = { allowed_formats: VIDEO_FORMATS, eager: VIDEO_EAGER, eager_async: 'true', folder: UPLOAD_FOLDERS[folder], timestamp };
    const vsignature = cloudinary.utils.api_sign_request(vparams, env.cloudinary.apiSecret);
    return res.json({
      cloudName: env.cloudinary.cloudName,
      apiKey: env.cloudinary.apiKey,
      uploadUrl: `https://api.cloudinary.com/v1_1/${env.cloudinary.cloudName}/video/upload`,
      folder: vparams.folder,
      allowedFormats: VIDEO_FORMATS,
      eager: VIDEO_EAGER,
      eagerAsync: 'true',
      timestamp,
      signature: vsignature,
      maxBytes: VIDEO_MAX_BYTES,
      chunkBytes: 20 * 1024 * 1024,
    });
  }
  const params = { allowed_formats: ALLOWED_FORMATS, folder: UPLOAD_FOLDERS[folder], timestamp };
  const signature = cloudinary.utils.api_sign_request(params, env.cloudinary.apiSecret);

  res.json({
    cloudName: env.cloudinary.cloudName,
    apiKey: env.cloudinary.apiKey,
    uploadUrl: `https://api.cloudinary.com/v1_1/${env.cloudinary.cloudName}/image/upload`,
    folder: params.folder,
    allowedFormats: ALLOWED_FORMATS,
    timestamp,
    signature,
    maxBytes: MAX_BYTES,
  });
});

export default router;
