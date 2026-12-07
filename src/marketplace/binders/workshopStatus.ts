import { wt } from "@/marketplace/i18n/workshopTextMarker";
/**
 * Depuis le pivot (22/11/2026), un atelier ne passe plus par une validation
 * Ma Reliure : il s'inscrit, prend l'essai ou l'abonnement, et travaille.
 * Le statut « approved » de l'ancien réseau ne gate donc plus son propre
 * espace — ses demandes, sa page publique, ses messages.
 *
 * Seuls « rejected » et « suspended » restent bloquants : c'est le levier
 * d'administration pour couper un atelier (abus, impayé, fraude).
 *
 * L'attribution de dossiers du réseau Oppe (matching, offres) garde, elle,
 * la règle « approved » : elle relève de l'ancien modèle et n'est pas ouverte
 * aux nouveaux ateliers.
 */
export const BLOCKED_WORKSHOP_STATUSES = ["rejected", "suspended"] as const;

/** Renvoyé tel quel par le serveur quand un atelier suspendu ou refusé tente une modification. */
export const WORKSHOP_SUSPENDED_MESSAGE = wt("Votre atelier est suspendu : vos documents restent consultables, mais aucune modification n'est possible.");

export function workshopCanWork(status: string | null | undefined): boolean {
  if (!status) return false;
  return !(BLOCKED_WORKSHOP_STATUSES as readonly string[]).includes(status);
}
