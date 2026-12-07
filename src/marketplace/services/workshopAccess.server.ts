import { fail } from "@/build/services/serverError";
import type { Supa } from "@/build/services/adminAuth.server";
import { BinderQuotesError, requireBinderId, requireWritableBinderId } from "./binderQuotes.server";
import { WORKSHOP_SUSPENDED_MESSAGE } from "@/marketplace/binders/workshopStatus";

/**
 * L'atelier de la session, pour les modules qui n'utilisent pas `run()` de binderQuotes.
 * Un compte sans atelier reste refusé (403), avec le code stable `no_binder` que l'écran traduit
 * et accompagne d'une orientation — jamais une erreur brute (audit #53, C4).
 */
export async function requireWorkshopAccess(sb: Supa, userId: string): Promise<string> {
  try {
    return await requireBinderId(sb, userId);
  } catch (error) {
    if (error instanceof BinderQuotesError && error.code === "no_binder") fail(403, "no_binder");
    throw error;
  }
}

/** Comme requireWorkshopAccess, pour une modification : un atelier suspendu ou refusé n'a que la lecture. */
export async function requireWritableWorkshopAccess(sb: Supa, userId: string): Promise<string> {
  try {
    return await requireWritableBinderId(sb, userId);
  } catch (error) {
    if (error instanceof BinderQuotesError && error.code === "no_binder") fail(403, "no_binder");
    if (error instanceof BinderQuotesError && error.code === "workshop_suspended") fail(403, WORKSHOP_SUSPENDED_MESSAGE);
    throw error;
  }
}
