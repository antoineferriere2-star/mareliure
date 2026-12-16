import { PGlite } from "@electric-sql/pglite";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { quoteRecipePrerequisites } from "./quoteRecipe.fixture";

// Accord en ligne d'un devis « client propre » sans acompte, sur les VRAIES migrations : avant
// 20261218100000 le déclencheur refusait l'accord du client (own_agreement_required) ; après, la
// réponse en ligne enregistre l'accord référencé dans la même transaction. Aucun appel réseau.
const id = (n: number) => `40000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const chain = ["20260919090000_marketplace_binder_quotes", "20260920100000_marketplace_binder_invoice_vat_mention",
  "20260921090000_marketplace_binder_contacts_works", "20260923100000_marketplace_quote_size_blocks_photos",
  "20260923110000_marketplace_document_branding", "20260923120000_marketplace_invoice_compliance",
  "20260928090000_marketplace_payment_circuits", "20260928110000_own_client_external_settlement",
  "20260928130000_work_logistics_manual", "20261001150000_own_client_seller_identity_contract_epoch",
  "20261212100000_quote_online_response", "20261213100000_quote_response_search_path"];
const FIX = "20261218100000_online_acceptance_records_own_agreement";
const migration = (name: string) => readFileSync(new URL(`../../../supabase/migrations/${name}.sql`, import.meta.url), "utf8");
const hash = (token: string) => createHash("sha256").update(token).digest("hex");
const seller = (extra: Record<string, string | null> = {}) => ({ workshopName: "Atelier QA", legalName: "Atelier QA", legalForm: "EI",
  addressLine1: "1 rue QA", postalCode: "75001", city: "Paris", country: "FR", siret: "12345678900012", ...extra });

class Bench {
  db = new PGlite();
  async setup(fixed: boolean) {
    await this.db.exec(quoteRecipePrerequisites);
    for (const name of chain) await this.db.exec(migration(name));
    if (fixed) { await this.db.exec(migration(FIX)); await this.db.exec(migration(FIX)); }
    await this.db.exec(`UPDATE storage.buckets SET created_at=now()-interval '1 hour' WHERE id='work-logistics-private';
      INSERT INTO auth.users VALUES('${id(1)}');
      INSERT INTO marketplace_binders VALUES('${id(2)}');
      INSERT INTO marketplace_binder_members VALUES('${id(2)}','${id(1)}','active');
      INSERT INTO marketplace_binder_clients(id,binder_id,name) VALUES('${id(3)}','${id(2)}','QA client fictif');`);
  }
  // Un devis envoyé, avec son lien de réponse ; `own` = client de l'atelier (sinon devis sans client).
  async quote(n: number, opts: { deposit?: number; own?: boolean; issuer?: object } = {}) {
    await this.db.query(`INSERT INTO marketplace_binder_quotes(id,binder_id,client_id,quote_number,status,issue_date,valid_until,client_name,
      currency,issuer,vat_regime,vat_mention,subtotal_cents,total_ht_cents,total_vat_cents,total_ttc_cents,deposit_cents)
      VALUES($1,$2,$3,$4,'sent','2026-12-01','2099-01-01','QA','EUR',$5,'FRANCHISE','QA',10000,10000,0,10000,$6)`,
      [id(n), id(2), opts.own === false ? null : id(3), `QA-${n}`, JSON.stringify(opts.issuer ?? seller()), opts.deposit ?? 0]);
    await this.db.query(`INSERT INTO marketplace_binder_quote_links(id,quote_id,binder_id,token_hash,expires_at)
      VALUES($1,$2,$3,$4,now()+interval '30 days')`, [id(500 + n), id(n), id(2), hash(`jeton-${n}`)]);
  }
  respond(n: number, decision: "accepted" | "refused") {
    return this.db.query("SELECT * FROM marketplace_respond_to_quote($1,$2,$3)", [hash(`jeton-${n}`), decision, "Camille Fictif"]);
  }
  async state(n: number) {
    const quote = (await this.db.query<{ status: string; snap: Record<string, unknown> }>(
      "SELECT status, payment_snapshot snap FROM marketplace_binder_quotes WHERE id=$1", [id(n)])).rows[0];
    const agreement = (await this.db.query<{ actor_id: string | null; response_link_id: string | null; evidence: string; terms: Record<string, unknown> }>(
      "SELECT * FROM marketplace_own_client_agreements WHERE quote_id=$1", [id(n)])).rows[0];
    const responses = Number((await this.db.query<{ n: number }>(
      "SELECT count(*)::int n FROM marketplace_binder_quote_responses WHERE quote_id=$1", [id(n)])).rows[0].n);
    return { quote, agreement, responses };
  }
}

const before = new Bench(), after = new Bench();
beforeAll(async () => { await before.setup(false); await after.setup(true); }, 60000);
afterAll(async () => { await before.db.close(); await after.db.close(); });

describe("accord en ligne d'un devis client propre sans acompte", () => {
  it("échouait avant la migration, sans rien enregistrer", async () => {
    await before.quote(10);
    await expect(before.respond(10, "accepted")).rejects.toThrow("own_agreement_required");
    expect(await before.state(10)).toMatchObject({ quote: { status: "sent" }, agreement: undefined, responses: 0 });
  });

  it("enregistre l'accord du client et accepte le devis", async () => {
    await after.quote(10);
    const rows = (await after.respond(10, "accepted")).rows;
    expect(rows).toEqual([{ quote_id: id(10), binder_id: id(2), decision: "accepted" }]);
    const { quote, agreement, responses } = await after.state(10);
    expect(responses).toBe(1);
    expect(quote.status).toBe("accepted");
    expect(agreement).toMatchObject({ actor_id: null, response_link_id: id(510), evidence: "Accord en ligne du client : Camille Fictif" });
    expect(agreement.terms).toMatchObject({ version: "own-external-v1", currency: "EUR", total_ttc_cents: 10000,
      platform_fee_cents: 0, channel: "online_response" });
    expect(quote.snap).toMatchObject({ circuit: "own_client", agreement_version: "own-external-v1",
      acceptance_evidence: "Accord en ligne du client : Camille Fictif" });
  });

  it("une seconde réponse reste refusée et l'accord ne se modifie pas", async () => {
    await expect(after.respond(10, "refused")).rejects.toThrow("quote_closed");
    await expect(after.db.query(`UPDATE marketplace_own_client_agreements SET evidence='modifiée QA' WHERE quote_id='${id(10)}'`))
      .rejects.toThrow("settlement_history_immutable");
  });

  it("un refus n'enregistre aucun accord", async () => {
    await after.quote(11);
    await after.respond(11, "refused");
    expect(await after.state(11)).toMatchObject({ quote: { status: "refused" }, agreement: undefined, responses: 1 });
  });

  it("un devis avec acompte s'accepte comme avant, sans accord référencé", async () => {
    await after.quote(12, { deposit: 3000 });
    await after.respond(12, "accepted");
    const { quote, agreement } = await after.state(12);
    expect(quote.status).toBe("accepted");
    expect(agreement).toBeUndefined();
    expect(quote.snap.agreement_version).toBeUndefined();
  });

  it("sans identité vendeur, le blocage reste entier (rien d'écrit)", async () => {
    await after.quote(13, { issuer: seller({ siret: null }) });
    await expect(after.respond(13, "accepted")).rejects.toThrow("own_agreement_required");
    expect(await after.state(13)).toMatchObject({ quote: { status: "sent" }, agreement: undefined, responses: 0 });
  });

  it("un accord déjà enregistré par l'atelier est conservé tel quel", async () => {
    await after.quote(14);
    const revision = (await after.db.query<{ c: { revision: string } }>("SELECT marketplace_own_contract($1,$2,$3) c", [id(14), id(2), id(1)])).rows[0].c.revision;
    await after.db.query("INSERT INTO marketplace_own_client_agreements(quote_id,binder_id,actor_id,evidence,terms) VALUES($1,$2,$3,$4,$5)",
      [id(14), id(2), id(1), "Accord e-mail QA 2026", JSON.stringify({ version: "own-external-v1", revision, currency: "EUR", total_ttc_cents: 10000 })]);
    await after.respond(14, "accepted");
    const { quote, agreement } = await after.state(14);
    expect(quote.status).toBe("accepted");
    expect(agreement).toMatchObject({ actor_id: id(1), response_link_id: null, evidence: "Accord e-mail QA 2026" });
  });

  it("un accord porte exactement un auteur : l'atelier ou le lien du client", async () => {
    await after.quote(15);
    const terms = JSON.stringify({ currency: "EUR", total_ttc_cents: 10000 });
    await expect(after.db.query("INSERT INTO marketplace_own_client_agreements(quote_id,binder_id,evidence,terms) VALUES($1,$2,'Sans auteur QA',$3)",
      [id(15), id(2), terms])).rejects.toThrow("one_author");
    await expect(after.db.query("INSERT INTO marketplace_own_client_agreements(quote_id,binder_id,actor_id,response_link_id,evidence,terms) VALUES($1,$2,$3,$4,'Deux auteurs QA',$5)",
      [id(15), id(2), id(1), id(515), terms])).rejects.toThrow("one_author");
  });

  it("la fonction reste fermée au navigateur", async () => {
    const rows = (await after.db.query<{ anon: boolean; auth: boolean }>(`SELECT
      has_function_privilege('anon','public.marketplace_respond_to_quote(text,text,text)','EXECUTE') anon,
      has_function_privilege('authenticated','public.marketplace_respond_to_quote(text,text,text)','EXECUTE') auth`)).rows[0];
    expect(rows).toEqual({ anon: false, auth: false });
  });
});
