import mongoose from 'mongoose';
import { VIDEO_PLATFORMS } from '../utils/enums.js';
import { assetUrl, baseOptions, langBlock, linkField, orderActive, publicIdField } from './_common.js';

const keys = ['title', 'desc'];

const schema = new mongoose.Schema(
  {
    // Fichier vidéo envoyé depuis l'administration (Cloudinary) : c'est lui que le site lit.
    video: assetUrl(),
    videoPublicId: publicIdField,
    // Anciennes fiches « lien externe » : conservées en base, plus affichées sur le site.
    platform: { type: String, enum: VIDEO_PLATFORMS },
    url: linkField(),
    thumbnail: assetUrl(),
    thumbnailPublicId: publicIdField,
    fallback: assetUrl(),
    duration: { type: String, trim: true, match: /^\d{1,2}(:\d{2}){1,2}$/ },
    fr: langBlock(keys, { required: true }),
    en: langBlock(keys),
    es: langBlock(keys),
    de: langBlock(keys),
    zh: langBlock(keys),
    ...orderActive,
  },
  baseOptions
);

schema.pre('validate', function requireSource(next) {
  if (!this.video && !this.url) this.invalidate('video', 'Envoyez un fichier vidéo.');
  next();
});

export const Video = mongoose.model('Video', schema);
