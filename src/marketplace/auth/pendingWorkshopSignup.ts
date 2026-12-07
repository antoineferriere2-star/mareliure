/**
 * Ce que le relieur a saisi en créant son compte, gardé le temps qu'il
 * vérifie son adresse e-mail : /activer-mon-atelier le reprend pour créer
 * l'atelier sans redemander le nom, l'atelier et la ville.
 *
 * Rangé par adresse e-mail (normalisée) : /activer-mon-atelier ne reprend que
 * l'entrée de l'adresse que la session vient de vérifier. Deux inscriptions
 * dans deux onglets, ou une inscription abandonnée suivie de la connexion d'un
 * autre compte, ne peuvent donc pas se mélanger (revue Codex de #232).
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

interface StoredEntry extends PendingWorkshopSignup {
  savedAt: number;
}

type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

function defaultStorage(): StorageLike | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

export function normalizeSignupEmail(email: string): string {
  return email.trim().toLowerCase();
}

function isValidEntry(value: unknown, now: number): value is StoredEntry {
  if (!value || typeof value !== "object") return false;
  const entry = value as Record<string, unknown>;
  return (
    typeof entry.savedAt === "number" &&
    entry.savedAt <= now &&
    now - entry.savedAt <= PENDING_WORKSHOP_SIGNUP_TTL_MS &&
    typeof entry.displayName === "string" &&
    entry.displayName.trim().length >= 2 &&
    typeof entry.workshopName === "string" &&
    entry.workshopName.trim().length >= 2 &&
    (entry.city === undefined || typeof entry.city === "string")
  );
}

/** Les entrées encore valables ; les expirées et les illisibles sont oubliées. */
function readAll(storage: StorageLike, now: number): Record<string, StoredEntry> {
  let raw: string | null = null;
  try {
    raw = storage.getItem(PENDING_WORKSHOP_SIGNUP_KEY);
  } catch {
    return {};
  }
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const entries: Record<string, StoredEntry> = {};
    for (const [email, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (email.includes("@") && isValidEntry(value, now)) entries[email] = value;
    }
    return entries;
  } catch {
    return {};
  }
}

function writeAll(storage: StorageLike, entries: Record<string, StoredEntry>): void {
  try {
    if (Object.keys(entries).length === 0) storage.removeItem(PENDING_WORKSHOP_SIGNUP_KEY);
    else storage.setItem(PENDING_WORKSHOP_SIGNUP_KEY, JSON.stringify(entries));
  } catch {
    // Stockage plein ou refusé : l'atelier sera simplement saisi à l'étape suivante.
  }
}

export function savePendingWorkshopSignup(
  email: string,
  signup: PendingWorkshopSignup,
  now = Date.now(),
  storage: StorageLike | null = defaultStorage(),
): void {
  if (!storage) return;
  const key = normalizeSignupEmail(email);
  if (!key.includes("@")) return;
  const entries = readAll(storage, now);
  const city = signup.city?.trim();
  entries[key] = {
    displayName: signup.displayName.trim(),
    workshopName: signup.workshopName.trim(),
    ...(city ? { city } : {}),
    savedAt: now,
  };
  writeAll(storage, entries);
}

/**
 * Reprend l'inscription de cette adresse — celle de la session vérifiée — et
 * l'efface : une reprise ne sert qu'une fois. Les entrées expirées sont
 * nettoyées au passage.
 */
export function takePendingWorkshopSignup(
  verifiedEmail: string | null | undefined,
  now = Date.now(),
  storage: StorageLike | null = defaultStorage(),
): PendingWorkshopSignup | null {
  if (!storage) return null;
  const entries = readAll(storage, now);
  const key = verifiedEmail ? normalizeSignupEmail(verifiedEmail) : "";
  const entry = key ? entries[key] : undefined;
  if (entry) delete entries[key];
  writeAll(storage, entries);
  if (!entry) return null;
  const city = entry.city?.trim();
  return {
    displayName: entry.displayName.trim(),
    workshopName: entry.workshopName.trim(),
    ...(city ? { city } : {}),
  };
}
