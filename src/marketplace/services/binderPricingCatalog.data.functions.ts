import { IMAGE_CMYK_MESSAGE } from "@/marketplace/quotes/jpegColor";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { admin } from "@/build/services/adminAuth.server";
import { fail } from "@/build/services/serverError";
import {
  BinderQuotesError,
  requireBinderId, requireWritableBinderId,
  type BinderQuotesErrorCode,
} from "./binderQuotes.server";
import {
  bulkAdjustBinderPrices,
  listBinderPricingCatalog,
  resetBinderPrices,
  saveBinderPriceOverride,
  setBinderPriceFavorite,
} from "./binderPricingCatalog.server";
import { WORKSHOP_SUSPENDED_MESSAGE } from "@/marketplace/binders/workshopStatus";

const messages: Record<BinderQuotesErrorCode, string> = {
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
  } catch (error) {
    if (error instanceof BinderQuotesError) fail(error.status, messages[error.code]);
    throw error;
  }
}

/** Une modification : refusée à un atelier suspendu ou refusé, qui garde la lecture. */
const runWrite = <T,>(userId: string, work: (binderId: string, sb: Awaited<ReturnType<typeof admin>>) => Promise<T>) =>
  run(userId, work, "write");

const pricingKey = z
  .string()
  .min(2)
  .max(80)
  .regex(/^[a-z0-9_]+$/);
const keys = z.array(pricingKey).min(1).max(45);

export const getMyPricingCatalog = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(({ context }) => run(context.userId, (binderId, sb) => listBinderPricingCatalog(sb, binderId)));

export const saveMyPriceOverride = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) =>
    z
      .object({
        pricingKey,
        unitPriceCents: z.number().int().min(0).max(100_000_000),
      })
      .strict()
      .parse(data),
  )
  .handler(({ context, data }) =>
    runWrite(context.userId, (binderId, sb) => saveBinderPriceOverride(sb, binderId, data)),
  );

export const setMyBasePriceFavorite = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) =>
    z.object({ pricingKey, isFavorite: z.boolean() }).strict().parse(data),
  )
  .handler(({ context, data }) =>
    runWrite(context.userId, (binderId, sb) => setBinderPriceFavorite(sb, binderId, data)),
  );

export const bulkAdjustMyPrices = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) =>
    z
      .object({
        pricingKeys: keys,
        percentBps: z.number().int().min(-9_000).max(50_000),
        source: z.enum(["base", "current"]),
      })
      .strict()
      .parse(data),
  )
  .handler(({ context, data }) =>
    runWrite(context.userId, (binderId, sb) => bulkAdjustBinderPrices(sb, binderId, data)),
  );

export const resetMyPrices = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) => z.object({ pricingKeys: keys }).strict().parse(data))
  .handler(({ context, data }) =>
    runWrite(context.userId, (binderId, sb) => resetBinderPrices(sb, binderId, data.pricingKeys)),
  );
