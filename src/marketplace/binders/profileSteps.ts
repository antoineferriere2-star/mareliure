/**
 * La page atelier se crée en trois étapes : qui vous êtes, ce que vous faites, puis l'aperçu et
 * la publication. Ce module dit ce qui manque à chaque étape et prépare ce qui part au serveur ;
 * l'écran ne porte aucune de ces règles.
 */
import { wt } from "@/marketplace/i18n/workshopTextMarker";

export const PROFILE_STEPS = [wt("Votre atelier"), wt("Votre travail"), wt("Aperçu et publication")] as const;
export type ProfileStep = 1 | 2 | 3;

export const MIN_BIO_LENGTH = 20;

export interface ProfileStepsDraft {
  workshopName: string;
  professionalName: string;
  city: string;
  professionalEmail: string | null;
  websiteUrl: string | null;
  instagramUrl: string | null;
  bio: string;
  skills: readonly string[];
  languages: readonly string[];
}

/** « www.atelier.fr » suffit : l'adresse complète est ajoutée à l'enregistrement. */
export function normalizeWebAddress(value: string | null): string | null {
  const text = value?.trim() ?? "";
  if (!text) return null;
  return /^https?:\/\//i.test(text) ? text : `https://${text}`;
}

/** Un lien affiché sur la page publique mène à un site : jamais `javascript:`, `data:` ou autre. */
export function isHttpAddress(value: string): boolean {
  return /^https?:\/\//i.test(value);
}

function isWebAddress(value: string | null): boolean {
  const url = normalizeWebAddress(value);
  if (!url) return true;
  try {
    return new URL(url).hostname.includes(".") && !/\s/.test(url);
  } catch {
    return false;
  }
}

export function stepMissing(draft: ProfileStepsDraft, step: ProfileStep): string[] {
  const missing: string[] = [];
  if (step === 1) {
    if (draft.workshopName.trim().length < 2) missing.push(wt("nom de l’atelier"));
    if (draft.professionalName.trim().length < 2) missing.push(wt("votre nom"));
    if (draft.city.trim().length < 2) missing.push(wt("ville"));
    const email = draft.professionalEmail?.trim();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) missing.push(wt("une adresse e-mail valide"));
    if (!isWebAddress(draft.websiteUrl) || !isWebAddress(draft.instagramUrl))
      missing.push(wt("une adresse web valide"));
  }
  if (step === 2) {
    if (draft.bio.trim().length < MIN_BIO_LENGTH) missing.push(wt("une présentation de 20 caractères au moins"));
    if (draft.skills.length === 0) missing.push(wt("au moins une spécialité"));
    if (draft.languages.length === 0) missing.push(wt("au moins une langue"));
  }
  return missing;
}

export function profileDraftMissing(draft: ProfileStepsDraft): string[] {
  return [...stepMissing(draft, 1), ...stepMissing(draft, 2)];
}

/** L'étape sur laquelle ouvrir l'écran : la première incomplète, sinon l'aperçu. */
export function firstIncompleteStep(draft: ProfileStepsDraft): ProfileStep {
  if (stepMissing(draft, 1).length) return 1;
  if (stepMissing(draft, 2).length) return 2;
  return 3;
}

/**
 * Ce qui part au serveur. Une étape pas encore remplie ne bloque pas l'enregistrement de
 * l'autre : une présentation trop courte laisse en place celle déjà enregistrée, et la langue
 * de l'espace vaut tant qu'aucune n'est choisie.
 */
export function profileSaveValues<T extends ProfileStepsDraft>(draft: T, savedBio: string, fallbackLanguage: string) {
  const bio = draft.bio.trim();
  return {
    ...draft,
    professionalEmail: draft.professionalEmail?.trim() || null,
    websiteUrl: normalizeWebAddress(draft.websiteUrl),
    instagramUrl: normalizeWebAddress(draft.instagramUrl),
    bio: !bio || bio.length >= MIN_BIO_LENGTH ? bio : savedBio,
    languages: draft.languages.length ? [...draft.languages] : [fallbackLanguage],
  };
}
