/**
 * Les server functions du catalogue de référence. Même patron que l'outil devis : `requireSupabaseAuth`
 * prouve qui appelle, `requireBinderId` résout SON atelier depuis la session — jamais depuis l'entrée —,
 * l'entrée est validée par un schéma strict, puis `binderReferenceCatalog.server.ts` fait le travail.
 */
import { IMAGE_CMYK_MESSAGE } from "@/marketplace/quotes/jpegColor";
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { admin } from "@/build/services/adminAuth.server";
import { fail } from "@/build/services/serverError";
import { favoriteInput, referenceServiceInput } from "@/marketplace/reference/catalogInput";
import { BinderQuotesError, requireBinderId, requireWritableBinderId, type BinderQuotesErrorCode } from "./binderQuotes.server";
import { addReferenceService, setServiceFavorite } from "./binderReferenceCatalog.server";
import { WORKSHOP_SUSPENDED_MESSAGE } from "@/marketplace/binders/workshopStatus";

const MESSAGES: Record<BinderQuotesErrorCode, string> = {
  no_binder: "Aucun atelier n'est associé à ce compte.",
  not_found: "Introuvable.",
  conflict: "Cette action n'est plus possible.",
  invalid_input: "Les informations envoyées ne sont pas valides.",
  image_cmyk: IMAGE_CMYK_MESSAGE,
  profile_incomplete: "Le profil de l'atelier est incomplet.",
  agreement_required: "agreement_required",
  seller_identity_completion_required: "seller_identity_completion_required",
  seller_changed: "seller_changed",
  photo_library_full: "Mes photos contient déjà 6 photos pour cette opération.",
  workshop_suspended: WORKSHOP_SUSPENDED_MESSAGE,
  email_failed: "L'opération n'a pas pu aboutir. Réessayez.",
  email_limit: ("L'opération n'a pas pu aboutir. Réessayez."),
  deposit_invoice_pending: ("L'opération n'a pas pu aboutir. Réessayez."),
  failed: "L'opération n'a pas pu aboutir. Réessayez.",
};

async function run<T>(
  userId: string,
  work: (binderId: string, sb: Awaited<ReturnType<typeof admin>>) => Promise<T>,
  mode: "read" | "write" = "read",
): Promise<T> {
  const sb = await admin();
  try {
    const binderId = mode === "write" ? await requireWritableBinderId(sb, userId) : await requireBinderId(sb, userId);
    return await work(binderId, sb);
  } catch (err) {
    if (err instanceof BinderQuotesError) fail(err.status, MESSAGES[err.code]);
    throw err;
  }
}

/** Une modification : refusée à un atelier suspendu ou refusé, qui garde la lecture. */
const runWrite = <T,>(userId: string, work: (binderId: string, sb: Awaited<ReturnType<typeof admin>>) => Promise<T>) =>
  run(userId, work, "write");

export const addMyReferenceService = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) => referenceServiceInput.parse(data))
  .handler(({ context, data }) => runWrite(context.userId, (binderId, sb) => addReferenceService(sb, binderId, data)));

export const setMyServiceFavorite = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) => favoriteInput.parse(data))
  .handler(({ context, data }) => runWrite(context.userId, (binderId, sb) => setServiceFavorite(sb, binderId, data)));
