/**
 * « Mot de passe oublié ? » passe par le lien et le code de connexion. Avec le
 * code, la page propose aussitôt un nouveau mot de passe. Avec le lien, /auth
 * se recharge et ouvrait directement l'espace : on garde donc, une heure (la
 * validité du lien), l'adresse pour laquelle une récupération est en cours, et
 * /auth propose le nouveau mot de passe si la session ouverte est la sienne
 * (revue Codex de #232). Aucun secret ici : seulement l'adresse et l'heure.
 */
export const PASSWORD_RECOVERY_KEY = "mr-password-recovery";
export const PASSWORD_RECOVERY_TTL_MS = 60 * 60 * 1000;

type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

function defaultStorage(): StorageLike | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

const normalize = (email: string) => email.trim().toLowerCase();

export function markPasswordRecovery(email: string, now = Date.now(), storage: StorageLike | null = defaultStorage()): void {
  const address = normalize(email);
  if (!storage || !address.includes("@")) return;
  try {
    storage.setItem(PASSWORD_RECOVERY_KEY, JSON.stringify({ email: address, at: now }));
  } catch {
    // Sans stockage, le lien ouvre l'espace ; le code, lui, propose toujours le mot de passe.
  }
}

/** Vrai si une récupération est en cours pour cette adresse ; l'intention est alors consommée. */
export function takePasswordRecovery(
  sessionEmail: string | null | undefined,
  now = Date.now(),
  storage: StorageLike | null = defaultStorage(),
): boolean {
  if (!storage) return false;
  let raw: string | null = null;
  try {
    raw = storage.getItem(PASSWORD_RECOVERY_KEY);
    storage.removeItem(PASSWORD_RECOVERY_KEY);
  } catch {
    return false;
  }
  if (!raw || !sessionEmail) return false;
  try {
    const parsed = JSON.parse(raw) as { email?: unknown; at?: unknown };
    return (
      typeof parsed.email === "string" &&
      typeof parsed.at === "number" &&
      parsed.at <= now &&
      now - parsed.at <= PASSWORD_RECOVERY_TTL_MS &&
      parsed.email === normalize(sessionEmail)
    );
  } catch {
    return false;
  }
}

export function clearPasswordRecovery(storage: StorageLike | null = defaultStorage()): void {
  try {
    storage?.removeItem(PASSWORD_RECOVERY_KEY);
  } catch {
    // rien à faire
  }
}
