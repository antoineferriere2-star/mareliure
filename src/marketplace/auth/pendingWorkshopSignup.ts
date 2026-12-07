/**
 * Ce que le relieur a saisi en créant son compte, gardé le temps qu'il
 * vérifie son adresse e-mail : /activer-mon-atelier le reprend pour créer
 * l'atelier sans redemander le nom, l'atelier et la ville.
 *
 * Jamais le mot de passe : celui-ci reste en mémoire dans la page et n'est
 * enregistré (updateUser) qu'après la vérification du code, sur la session
 * que ce code vient d'ouvrir. localStorage plutôt que sessionStorage : le
 * lien de l'e-mail s'ouvre souvent dans un nouvel onglet.
 */
export const PENDING_WORKSHOP_SIGNUP_KEY = "mr-pending-workshop-signup";
export const PENDING_WORKSHOP_SIGNUP_TTL_MS = 24 * 60 * 60 * 1000;

export interface PendingWorkshopSignup {
  displayName: string;
  workshopName: string;
  city?: string;
}

type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

function defaultStorage(): StorageLike | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

export function savePendingWorkshopSignup(
  signup: PendingWorkshopSignup,
  now = Date.now(),
  storage: StorageLike | null = defaultStorage(),
): void {
  if (!storage) return;
  const city = signup.city?.trim();
  const value = {
    displayName: signup.displayName.trim(),
    workshopName: signup.workshopName.trim(),
    ...(city ? { city } : {}),
    savedAt: now,
  };
  try {
    storage.setItem(PENDING_WORKSHOP_SIGNUP_KEY, JSON.stringify(value));
  } catch {
    // Stockage plein ou refusé : l'atelier sera simplement saisi à l'étape suivante.
  }
}

export function readPendingWorkshopSignup(
  now = Date.now(),
  storage: StorageLike | null = defaultStorage(),
): PendingWorkshopSignup | null {
  if (!storage) return null;
  let raw: string | null = null;
  try {
    raw = storage.getItem(PENDING_WORKSHOP_SIGNUP_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const savedAt = typeof parsed.savedAt === "number" ? parsed.savedAt : 0;
    const displayName = typeof parsed.displayName === "string" ? parsed.displayName.trim() : "";
    const workshopName = typeof parsed.workshopName === "string" ? parsed.workshopName.trim() : "";
    const city = typeof parsed.city === "string" ? parsed.city.trim() : "";
    if (now - savedAt > PENDING_WORKSHOP_SIGNUP_TTL_MS || savedAt > now || displayName.length < 2 || workshopName.length < 2) {
      clearPendingWorkshopSignup(storage);
      return null;
    }
    return { displayName, workshopName, ...(city ? { city } : {}) };
  } catch {
    clearPendingWorkshopSignup(storage);
    return null;
  }
}

export function clearPendingWorkshopSignup(storage: StorageLike | null = defaultStorage()): void {
  try {
    storage?.removeItem(PENDING_WORKSHOP_SIGNUP_KEY);
  } catch {
    // rien à faire
  }
}
