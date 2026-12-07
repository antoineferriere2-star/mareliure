import { isTestWorkshop, TEST_WORKSHOP_NOTICE_CAPTURE } from "@/marketplace/binders/testWorkshop.server";
import type { Supa } from "@/build/services/adminAuth.server";
import { workshopOrigin } from "@/marketplace/billing/workshopSubscription";
import { assertExpectedStripeAccount } from "@/marketplace/stripe/stripeClient.server";
import { canonicalHome, type MarketplaceBrand } from "@/marketplace/brand/brandConfig";
import { workshopText, type WorkshopTextVars } from "@/marketplace/i18n/workshopTextCore";
import { workshopAudience } from "./workshopAudience";

/** The persisted notice stays visible even if delivery fails. Webhook retries resume the email. */
export async function notifyWorkshop(
  sb: Supa,
  notice: {
    id: string;
    binderId: string;
    heading: string;
    intro: string;
    brand?: MarketplaceBrand;
    /** Page de l'espace atelier ouverte par le bouton ; l'abonnement par défaut. */
    ctaPath?: string;
    ctaLabel?: string;
    /**
     * Domaine du bouton, quand il dépend de la marque : la session d'un atelier est rangée par
     * domaine, un lien Ma Reliure ne la retrouve pas sur Fine Bindery. Sinon `workshopOrigin()`.
     */
    ctaOrigin?: string;
    /**
     * Le texte à traduire quand `heading`/`intro` contiennent des valeurs : clés du dictionnaire
     * atelier (`workshopText/notices.ts`) et leurs variables. Sans lui, `heading`/`intro` servent de clés.
     */
    template?: { heading: string; intro: string; vars: WorkshopTextVars };
  },
) {
  // La langue suit le pays de l'atelier ; Ma Reliure reste en français (workshopAudience.ts).
  const binder = await sb
    .from("marketplace_binders")
    .select("user_id, country_code")
    .eq("id", notice.binderId)
    .maybeSingle();
  if (binder.error) throw binder.error;
  const audience = workshopAudience(binder.data?.country_code as string | null | undefined, notice.brand);
  const brand = audience.brand;
  const say = (fr: string, vars?: WorkshopTextVars) => workshopText(audience.language, brand === "FINE_BINDERY", fr, vars);
  const source = notice.template ?? { heading: notice.heading, intro: notice.intro, vars: undefined };
  const heading = say(source.heading, source.vars);
  const intro = say(source.intro, source.vars);
  const ctaLabel = say(notice.ctaLabel ?? "Ouvrir mon atelier");
  const ctaPath = notice.ctaPath ?? "/atelier/abonnement";
  const ctaOrigin = () =>
    notice.ctaOrigin ?? (brand === "FINE_BINDERY" ? canonicalHome("FINE_BINDERY").replace(/\/+$/, "") : workshopOrigin());
  const brandName = brand === "FINE_BINDERY" ? "Fine Bindery" : "Ma Reliure";
  const inserted = await sb.from("marketplace_workshop_notices").upsert(
    {
      id: notice.id,
      binder_id: notice.binderId,
      heading,
      intro,
    },
    { onConflict: "id", ignoreDuplicates: true },
  );
  if (inserted.error) throw inserted.error;
  const claimed = await sb.rpc("marketplace_claim_workshop_notice", { p_id: notice.id });
  if (claimed.error) throw claimed.error;
  if (!claimed.data) {
    const current = await sb
      .from("marketplace_workshop_notices")
      .select("sent_at,captured_at")
      .eq("id", notice.id)
      .single();
    if (current.error) throw current.error;
    if (current.data.sent_at || current.data.captured_at) return;
    throw new Error("workshop_notice_in_progress");
  }
  try {
    if (await isTestWorkshop(sb, notice.binderId)) {
      const saved = await sb
        .from("marketplace_workshop_notices")
        .update({ captured_at: new Date().toISOString(), captured_text: TEST_WORKSHOP_NOTICE_CAPTURE, processing_until: null, claim_token: null })
        .eq("id", notice.id)
        .eq("claim_token", claimed.data);
      if (saved.error) throw saved.error;
      return;
    }
    if (process.env.WORKSHOP_NOTICE_TEST_CAPTURE === "true") {
      // Fail closed outside the existing isolated recipe; never mark a capture as sent.
      if (
        !process.env.STRIPE_SECRET_KEY?.startsWith("sk_test_") ||
        process.env.STRIPE_EXPECTED_ACCOUNT_ID !== "acct_1UGISJKB3EBc6Slh" ||
        process.env.SUPABASE_URL !== "https://qwfhebtxeubfmvvdsqdt.supabase.co"
      )
        throw new Error("workshop_notice_capture_requires_isolated_test_environment");
      await assertExpectedStripeAccount();
      const [{ render }, React, { template }] = await Promise.all([
        import("@react-email/render"),
        import("react"),
        import("@/lib/email-templates/case-activity"),
      ]);
      const text = await render(
        React.createElement(template.component, {
          brandName,
          locale: audience.emailLocale,
          heading,
          intro,
          ctaLabel,
          ctaUrl: `${ctaOrigin()}${ctaPath}`,
        }),
        { plainText: true },
      );
      const saved = await sb
        .from("marketplace_workshop_notices")
        .update({
          captured_at: new Date().toISOString(),
          captured_text: text,
          processing_until: null,
          claim_token: null,
        })
        .eq("id", notice.id)
        .eq("claim_token", claimed.data);
      if (saved.error) throw saved.error;
      return;
    }
    const ownerId = binder.data?.user_id as string | null | undefined;
    if (!ownerId) throw new Error("workshop_owner_missing");
    const owner = await sb.auth.admin.getUserById(ownerId);
    if (owner.error || !owner.data.user?.email) throw new Error("workshop_owner_email_missing");
    const { sendTemplateEmail } = await import("@/lib/email-templates/send-email");
    const result = await sendTemplateEmail("case-activity", owner.data.user.email, {
      brand,
      idempotencyKey: `workshop-${notice.id}`,
      templateData: {
        brandName,
        locale: audience.emailLocale,
        heading,
        intro,
        ctaLabel,
        ctaUrl: `${ctaOrigin()}${ctaPath}`,
      },
    });
    if (!result.sent) throw new Error("workshop_notice_not_delivered");
    const saved = await sb
      .from("marketplace_workshop_notices")
      .update({ sent_at: new Date().toISOString(), processing_until: null, claim_token: null })
      .eq("id", notice.id)
      .eq("claim_token", claimed.data);
    if (saved.error) throw saved.error;
  } catch (error) {
    await sb
      .from("marketplace_workshop_notices")
      .update({ processing_until: null, claim_token: null })
      .eq("id", notice.id)
      .eq("claim_token", claimed.data);
    throw error;
  }
}
