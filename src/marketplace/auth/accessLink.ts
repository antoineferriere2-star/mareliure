/**
 * Le lien — et le code — de connexion d'un espace Ma Reliure.
 *
 * Pas de mot de passe côté client : une personne qui a confié un livre une
 * fois n'a pas à en créer un, et un mot de passe oublié serait la première
 * raison de ne jamais revenir. Elle donne son adresse, reçoit un e-mail, et
 * atterrit sur « Mes livres » — où le livre qu'elle a présenté l'attend,
 * rattaché côté serveur par l'adresse que ce lien vient de vérifier
 * (`claimCasesByVerifiedEmail`).
 *
 * Le même e-mail porte deux façons d'entrer, pas deux envois : un bouton
 * (le lien) et, juste en dessous, le code que Supabase associe au même jeton
 * (`{{ .Token }}` dans `supabase/templates/mareliure/magic-link.html`).
 * Le code existe pour les cas où le lien n'ouvre rien — messagerie qui
 * pré-visite les liens, redirection vers une autre application sur mobile,
 * client mail qui bloque l'ouverture — sans demander un second envoi.
 *
 * Le premier lien ou le premier code ouvre l'espace (`shouldCreateUser`).
 * Ils ramènent sur `/auth`, qui demande au serveur où envoyer le compte : un
 * atelier ou l'équipe qui passeraient par là arrivent chez eux, pas chez un
 * client.
 *
 * L'e-mail lui-même part de Supabase Auth, par le SMTP de Resend sur
 * mareliure.fr, avec les modèles de `supabase/templates/mareliure/`.
 */
import { MARELIURE_CONTACT_EMAIL } from "@/marketplace/legal/legalEntity";

/** Tel que la production le règle : `mailer_otp_exp` = 3600 secondes. */
export const ACCESS_LINK_VALIDITY = "une heure";

/** Tel que la production le règle : `smtp_max_frequency` = 60 secondes par adresse. */
export const ACCESS_LINK_RESEND_DELAY_SECONDS = 60;

/** Tel que la production le règle : `mailer_otp_length` = 8 chiffres. */
export const ACCESS_CODE_LENGTH = 8;

export const ACCESS_LINK_MESSAGES = {
  invalid: "Cette adresse e-mail ne semble pas valide.",
  tooSoon:
    "Un lien vient d'être envoyé à cette adresse. Attendez une minute avant d'en demander un autre.",
  unavailable: `L'envoi du lien est momentanément indisponible. Votre projet est bien enregistré ; vous pouvez nous écrire à ${MARELIURE_CONTACT_EMAIL}.`,
  failed: "Le lien n'a pas pu être envoyé. Réessayez dans un instant.",
  codeMissing: "Saisissez le code reçu par e-mail.",
  codeInvalid: "Ce code n'est pas reconnu, ou a expiré. Vérifiez-le ou demandez-en un nouveau.",
  linkExpired: "Ce lien de connexion a expiré ou a déjà servi. Demandez-en un nouveau ci-dessous.",
  linkFailed: "Ce lien de connexion n'a pas pu être utilisé. Demandez-en un nouveau ci-dessous.",
} as const;

/**
 * La clé de chaque message, pour qu'une page traduite (Fine Bindery) affiche le sien :
 * ces fonctions rendent toujours la phrase française et sa clé, la page choisit.
 */
export type AccessMessageKey = keyof typeof ACCESS_LINK_MESSAGES;

/** La seule méthode du client Supabase dont ce module a besoin pour envoyer. */
export interface OtpAuth {
  signInWithOtp(credentials: {
    email: string;
    options?: { emailRedirectTo?: string; shouldCreateUser?: boolean };
  }): Promise<{ error: { code?: string; status?: number } | null }>;
}

/**
 * Séparée de `OtpAuth` : vérifier un code n'a besoin que de `verifyOtp`, et
 * un test de `requestAccessLink` ne doit pas avoir à fournir une méthode dont
 * il ne se sert pas.
 */
export interface OtpVerify {
  verifyOtp(params: {
    email: string;
    token: string;
    type: "email";
  }): Promise<{ error: { code?: string; status?: number } | null }>;
}

export type AccessLinkResult = { ok: true } | { ok: false; message: string; key: AccessMessageKey };

const refusal = (key: AccessMessageKey) => ({ ok: false as const, message: ACCESS_LINK_MESSAGES[key], key });

const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Une phrase pour chaque refus de Supabase qu'une personne peut rencontrer. */
export function accessLinkErrorMessage(error: { code?: string; status?: number }): string {
  return ACCESS_LINK_MESSAGES[accessLinkErrorKey(error)];
}

export function accessLinkErrorKey(error: { code?: string; status?: number }): AccessMessageKey {
  switch (error.code) {
    case "over_email_send_rate_limit":
    case "over_request_rate_limit":
      return "tooSoon";
    case "email_address_invalid":
    case "validation_failed":
      return "invalid";
    // Inscriptions fermées, e-mail désactivé, ou SMTP par défaut qui refuse
    // toute adresse hors de l'équipe du projet : rien que la personne puisse
    // corriger elle-même.
    case "signup_disabled":
    case "otp_disabled":
    case "email_provider_disabled":
    case "email_address_not_authorized":
      return "unavailable";
  }
  if (error.status === 429) return "tooSoon";
  return "failed";
}

export async function requestAccessLink(
  auth: OtpAuth,
  email: string,
  origin: string,
  space?: "atelier",
  locale?: string,
): Promise<AccessLinkResult> {
  const address = email.trim();
  if (!EMAIL_SHAPE.test(address)) return refusal("invalid");
  // Le retour par le lien garde l'espace et, sur Fine Bindery, la langue de la page.
  const params = new URLSearchParams();
  if (space === "atelier") params.set("space", "atelier");
  if (locale) params.set("locale", locale);
  const query = params.toString();
  try {
    const { error } = await auth.signInWithOtp({
      email: address,
      options: {
        emailRedirectTo: `${origin.replace(/\/+$/, "")}/auth${query ? `?${query}` : ""}`,
        shouldCreateUser: true,
      },
    });
    return error ? refusal(accessLinkErrorKey(error)) : { ok: true };
  } catch {
    return refusal("failed");
  }
}

export type AccessCodeResult = AccessLinkResult;

/**
 * Chiffres uniquement, une plage plutôt que la longueur exacte du réglage
 * courant (`ACCESS_CODE_LENGTH`) : un changement de `mailer_otp_length` côté
 * Supabase ne doit pas exiger un redéploiement du client pour continuer à
 * accepter un code par ailleurs valide.
 */
const CODE_SHAPE = /^[0-9]{4,10}$/;

/** Le pendant de `accessLinkErrorMessage` pour un code plutôt qu'un lien. */
export function accessCodeErrorMessage(error: { code?: string; status?: number }): string {
  return ACCESS_LINK_MESSAGES[accessCodeErrorKey(error)];
}

export function accessCodeErrorKey(error: { code?: string; status?: number }): AccessMessageKey {
  switch (error.code) {
    case "over_email_send_rate_limit":
    case "over_request_rate_limit":
      return "tooSoon";
    // Même jeton que le lien : Supabase renvoie ce code aussi bien pour un
    // code expiré que pour un code déjà utilisé ou mal recopié.
    case "otp_expired":
      return "codeInvalid";
  }
  if (error.status === 401 || error.status === 403) return "codeInvalid";
  if (error.status === 429) return "tooSoon";
  return "failed";
}

/**
 * Vérifie le code reçu dans le même e-mail que le lien — même jeton,
 * `type: "email"` étant la valeur que Supabase attend pour un OTP envoyé par
 * `signInWithOtp` (lien magique ou code, indifféremment).
 */
export async function verifyAccessCode(
  auth: OtpVerify,
  email: string,
  code: string,
): Promise<AccessCodeResult> {
  const token = code.trim();
  if (!CODE_SHAPE.test(token)) return refusal("codeMissing");
  try {
    const { error } = await auth.verifyOtp({ email: email.trim(), token, type: "email" });
    return error ? refusal(accessCodeErrorKey(error)) : { ok: true };
  } catch {
    return refusal("failed");
  }
}

/**
 * Le lien a échoué avant d'ouvrir une session : Supabase renvoie sur `/auth`
 * avec l'erreur dans le fragment (`#error_code=otp_expired`) ou, plus rarement,
 * dans la requête. Sans ce message, la personne retombe sur un formulaire
 * vierge sans savoir pourquoi son lien n'a rien fait.
 */
export function linkErrorFromUrl(hash: string, search: string): string | null {
  const key = linkErrorKeyFromUrl(hash, search);
  return key ? ACCESS_LINK_MESSAGES[key] : null;
}

export function linkErrorKeyFromUrl(hash: string, search: string): "linkExpired" | "linkFailed" | null {
  const fragment = new URLSearchParams(hash.replace(/^#/, ""));
  const query = new URLSearchParams(search.replace(/^\?/, ""));
  const code = fragment.get("error_code") ?? query.get("error_code");
  const error = fragment.get("error") ?? query.get("error");
  if (!code && !error) return null;
  return code === "otp_expired" ? "linkExpired" : "linkFailed";
}
