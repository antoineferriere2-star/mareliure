/** L'atelier est prévenu dès que son client répond à un devis en ligne. */
import type { Supa } from "@/build/services/adminAuth.server";
import type { MarketplaceBrand } from "@/marketplace/brand/brandConfig";
import type { PublicQuoteDecision } from "@/marketplace/quotes/publicQuote";
import { wt } from "@/marketplace/i18n/workshopTextMarker";
import { notifyWorkshop } from "./workshopNotices.server";

export async function notifyQuoteResponse(
  sb: Supa,
  input: { binderId: string; quoteId: string; number: string; clientName: string; signerName: string; decision: PublicQuoteDecision; brand: MarketplaceBrand },
) {
  const accepted = input.decision === "accepted";
  const heading = accepted ? wt("Devis {number} accepté en ligne") : wt("Devis {number} refusé en ligne");
  const intro = accepted
    ? wt("{client} a accepté le devis {number} en ligne, sous le nom « {signer} ». Il est passé à « Accepté » dans votre espace atelier.")
    : wt("{client} a refusé le devis {number} en ligne, sous le nom « {signer} ». Il est passé à « Refusé » dans votre espace atelier.");
  const vars = { number: input.number, client: input.clientName, signer: input.signerName };
  await notifyWorkshop(sb, {
    id: `quote-response-${input.quoteId}`,
    binderId: input.binderId,
    brand: input.brand,
    heading,
    intro,
    ctaPath: `/atelier/devis/${input.quoteId}`,
    ctaLabel: wt("Voir le devis"),
    template: { heading, intro, vars },
  });
}
