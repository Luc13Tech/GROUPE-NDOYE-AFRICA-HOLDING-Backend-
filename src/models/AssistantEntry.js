import mongoose from 'mongoose';
import { ASSISTANT_CATEGORIES } from '../utils/enums.js';
import { baseOptions, langMap, orderActive, safeText } from './_common.js';

/**
 * Fiche de l'assistant du site : des mots-clés (toutes langues, séparés par des virgules), une question type
 * et une réponse dans les 5 langues. Aucune IA externe : le navigateur du visiteur choisit la fiche la plus proche.
 * Dans les réponses, les repères {{fixe}}, {{whatsapp}}, {{villas}}… sont remplacés par le contenu à jour du site.
 */
const schema = new mongoose.Schema(
  {
    code: safeText(60, { required: true, match: [/^[a-z0-9-]+$/, 'Code : lettres minuscules, chiffres et tirets uniquement.'] }),
    category: { type: String, enum: ASSISTANT_CATEGORIES, default: 'plateforme' },
    keywords: safeText(4000, { required: true }),
    question: langMap({ required: true }),
    answer: langMap({ required: true }),
    ...orderActive,
  },
  baseOptions
);

export const AssistantEntry = mongoose.model('AssistantEntry', schema);
