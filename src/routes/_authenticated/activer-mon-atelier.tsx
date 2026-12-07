import { createFileRoute, useNavigate, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState, type FormEvent } from "react";
import { supabase } from "@/integrations/supabase/client";
import {
  activateMyBinderInvitation,
  createMyBinderWorkspace,
  getMyPendingBinderInvitations,
} from "@/marketplace/services/marketplace.data.functions";
import { LandingFooter, LandingHeader } from "@/marketplace/pages/landing/LandingChrome";
import { FineBinderyFooter, FineBinderyHeader } from "@/marketplace/pages/fineBindery/FineBinderyChrome";
import {
  FineBinderyWorkspaceProvider,
  useFineBinderyWorkspace,
} from "@/marketplace/i18n/FineBinderyWorkspaceContext";
import type { FineBinderyLocale } from "@/marketplace/i18n/fineBinderyLocale";
import {
  takePendingWorkshopSignup,
  type PendingWorkshopSignup,
} from "@/marketplace/auth/pendingWorkshopSignup";

export const Route = createFileRoute("/_authenticated/activer-mon-atelier")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Activer mon atelier — Ma Reliure" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: ActivateMyWorkshopPage,
});

type Invitation = { id: string; workshopName: string; expiresAt: string };

/** Textes de la page, par langue — Ma Reliure en français, Fine Bindery dans la langue choisie. */
const ACTIVATION_COPY = {
  fr: {
    title: "Activer mon atelier — Ma Reliure",
    eyebrow: "Votre atelier",
    heading: "Mon espace atelier",
    invitationLead: "Une invitation vous attend. Activez-la pour rejoindre cet atelier.",
    createLead: "Créez votre espace de travail en quelques instants. Vous pouvez préparer vos prestations, vos devis, vos clients et vos dossiers dès maintenant, sans attendre de validation.",
    checking: "Recherche de votre invitation…",
    creating: "Création de votre atelier…",
    checkFailed: "Impossible de vérifier vos invitations. Réessayez dans un instant.",
    activateFailed: "L'activation a échoué. Réessayez.",
    createFailed: "La création de l'atelier a échoué. Réessayez.",
    formHeading: "Créer mon atelier",
    displayName: "Votre nom",
    workshopName: "Nom de votre atelier",
    city: "Ville",
    optional: "(facultatif)",
    note: "Votre espace s'ouvre immédiatement. Vos clients passent par votre propre lien de prise de projet.",
    createButton: (busy: boolean) => (busy ? "Création…" : "Créer mon espace atelier"),
    validUntil: (date: string) => `Invitation valable jusqu'au ${date}.`,
    activateButton: (busy: boolean) => (busy ? "Activation…" : "Activer mon accès à cet atelier"),
    dateLocale: "fr-FR",
  },
  en: {
    title: "Activate my workshop — Fine Bindery",
    eyebrow: "Your workshop",
    heading: "My workshop space",
    invitationLead: "An invitation is waiting for you. Activate it to join this workshop.",
    createLead: "Set up your workspace in a moment. You can prepare your services, quotes, clients and files straight away, with no approval to wait for.",
    checking: "Looking for your invitation…",
    creating: "Creating your workshop…",
    checkFailed: "Your invitations could not be checked. Please try again in a moment.",
    activateFailed: "Activation failed. Please try again.",
    createFailed: "The workshop could not be created. Please try again.",
    formHeading: "Create my workshop",
    displayName: "Your name",
    workshopName: "Workshop name",
    city: "City",
    optional: "(optional)",
    note: "Your space opens straight away. Your clients reach you through your own project-intake link.",
    createButton: (busy: boolean) => (busy ? "Creating…" : "Create my workshop space"),
    validUntil: (date: string) => `Invitation valid until ${date}.`,
    activateButton: (busy: boolean) => (busy ? "Activating…" : "Activate my access to this workshop"),
    dateLocale: "en-GB",
  },
  de: {
    title: "Werkstatt aktivieren — Fine Bindery",
    eyebrow: "Ihre Werkstatt",
    heading: "Mein Werkstattbereich",
    invitationLead: "Eine Einladung wartet auf Sie. Aktivieren Sie sie, um dieser Werkstatt beizutreten.",
    createLead: "Richten Sie Ihren Arbeitsbereich in wenigen Augenblicken ein. Leistungen, Angebote, Kundschaft und Akten können Sie sofort vorbereiten, ohne auf eine Freigabe zu warten.",
    checking: "Ihre Einladung wird gesucht…",
    creating: "Ihre Werkstatt wird angelegt…",
    checkFailed: "Ihre Einladungen konnten nicht geprüft werden. Bitte versuchen Sie es gleich noch einmal.",
    activateFailed: "Die Aktivierung ist fehlgeschlagen. Bitte erneut versuchen.",
    createFailed: "Die Werkstatt konnte nicht angelegt werden. Bitte erneut versuchen.",
    formHeading: "Meine Werkstatt anlegen",
    displayName: "Ihr Name",
    workshopName: "Name der Werkstatt",
    city: "Stadt",
    optional: "(optional)",
    note: "Ihr Bereich öffnet sich sofort. Ihre Kundschaft erreicht Sie über Ihren eigenen Projektlink.",
    createButton: (busy: boolean) => (busy ? "Wird angelegt…" : "Werkstattbereich anlegen"),
    validUntil: (date: string) => `Einladung gültig bis ${date}.`,
    activateButton: (busy: boolean) => (busy ? "Wird aktiviert…" : "Zugang zu dieser Werkstatt aktivieren"),
    dateLocale: "de-DE",
  },
  it: {
    title: "Attiva il mio laboratorio — Fine Bindery",
    eyebrow: "Il tuo laboratorio",
    heading: "Il mio spazio laboratorio",
    invitationLead: "Ti aspetta un invito. Attivalo per unirti a questo laboratorio.",
    createLead: "Crea il tuo spazio di lavoro in pochi istanti. Puoi preparare servizi, preventivi, clienti e pratiche subito, senza attendere alcuna approvazione.",
    checking: "Ricerca del tuo invito…",
    creating: "Creazione del laboratorio…",
    checkFailed: "Impossibile verificare gli inviti. Riprova tra poco.",
    activateFailed: "Attivazione non riuscita. Riprova.",
    createFailed: "Impossibile creare il laboratorio. Riprova.",
    formHeading: "Crea il mio laboratorio",
    displayName: "Il tuo nome",
    workshopName: "Nome del laboratorio",
    city: "Città",
    optional: "(facoltativo)",
    note: "Il tuo spazio si apre subito. I clienti ti raggiungono tramite il tuo link per le richieste.",
    createButton: (busy: boolean) => (busy ? "Creazione…" : "Crea lo spazio laboratorio"),
    validUntil: (date: string) => `Invito valido fino al ${date}.`,
    activateButton: (busy: boolean) => (busy ? "Attivazione…" : "Attiva l'accesso a questo laboratorio"),
    dateLocale: "it-IT",
  },
  es: {
    title: "Activar mi taller — Fine Bindery",
    eyebrow: "Tu taller",
    heading: "Mi espacio de taller",
    invitationLead: "Te espera una invitación. Actívala para unirte a este taller.",
    createLead: "Crea tu espacio de trabajo en unos instantes. Puedes preparar servicios, presupuestos, clientes y expedientes desde ya, sin esperar ninguna validación.",
    checking: "Buscando tu invitación…",
    creating: "Creando tu taller…",
    checkFailed: "No se pudieron comprobar tus invitaciones. Inténtalo de nuevo en un momento.",
    activateFailed: "La activación ha fallado. Inténtalo de nuevo.",
    createFailed: "No se pudo crear el taller. Inténtalo de nuevo.",
    formHeading: "Crear mi taller",
    displayName: "Tu nombre",
    workshopName: "Nombre del taller",
    city: "Ciudad",
    optional: "(opcional)",
    note: "Tu espacio se abre al momento. Tus clientes te contactan a través de tu propio enlace de proyectos.",
    createButton: (busy: boolean) => (busy ? "Creando…" : "Crear mi espacio de taller"),
    validUntil: (date: string) => `Invitación válida hasta el ${date}.`,
    activateButton: (busy: boolean) => (busy ? "Activando…" : "Activar mi acceso a este taller"),
    dateLocale: "es-ES",
  },
} satisfies Record<FineBinderyLocale, unknown>;

function ActivateMyWorkshopPage() {
  return (
    <FineBinderyWorkspaceProvider>
      <ActivateMyWorkshop />
    </FineBinderyWorkspaceProvider>
  );
}

function ActivateMyWorkshop() {
  const navigate = useNavigate();
  const router = useRouter();
  const { isFineBindery, locale } = useFineBinderyWorkspace();
  const copy = ACTIVATION_COPY[isFineBindery ? locale : "fr"];
  const getInvitations = useServerFn(getMyPendingBinderInvitations);
  const activate = useServerFn(activateMyBinderInvitation);
  const createWorkspace = useServerFn(createMyBinderWorkspace);
  const [invitations, setInvitations] = useState<Invitation[] | null>(null);
  const [loading, setLoading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [displayName, setDisplayName] = useState("");
  const [workshopName, setWorkshopName] = useState("");
  const [city, setCity] = useState("");

  useEffect(() => {
    if (isFineBindery) document.title = copy.title;
  }, [isFineBindery, copy.title]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([getInvitations(), supabase.auth.getSession()])
      .then(([items, { data }]) => {
        if (cancelled) return;
        setInvitations(items);
        // Saisi à l'inscription (/auth), sous l'adresse que la session vient de vérifier :
        // l'entrée d'une autre adresse n'est jamais reprise (revue Codex de #232).
        // Sans invitation en attente, l'atelier est créé tout de suite ; avec une invitation,
        // les champs sont pré-remplis et le relieur choisit.
        const pending = takePendingWorkshopSignup(data.session?.user.email);
        if (!pending) return;
        setDisplayName(pending.displayName);
        setWorkshopName(pending.workshopName);
        setCity(pending.city ?? "");
        if (items.length === 0) void createFrom(pending);
      })
      .catch(() => {
        if (!cancelled) setError(copy.checkFailed);
      });
    return () => { cancelled = true; };
  // createFrom et copy ne servent qu'au premier chargement.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [getInvitations]);

  // Les messages du serveur sont rédigés en français : Fine Bindery affiche le sien.
  const failure = (cause: unknown, fallback: string) =>
    !isFineBindery && cause instanceof Error ? cause.message : fallback;

  async function handleActivate(invitationId: string) {
    setLoading(invitationId);
    setError(null);
    try {
      await activate({ data: { invitationId } });
      await router.invalidate();
      await navigate({ to: "/atelier", replace: true });
    } catch (cause) {
      setError(failure(cause, copy.activateFailed));
      setLoading(null);
    }
  }

  async function createFrom(values: PendingWorkshopSignup) {
    setLoading("new");
    setError(null);
    try {
      await createWorkspace({ data: {
        displayName: values.displayName, workshopName: values.workshopName, city: values.city || undefined,
      } });
      await router.invalidate();
      await navigate({ to: "/atelier", replace: true });
    } catch (cause) {
      setError(failure(cause, copy.createFailed));
      setLoading(null);
    }
  }

  function handleCreate(event: FormEvent) {
    event.preventDefault();
    void createFrom({ displayName, workshopName, city });
  }

  return (
    <div className="mr-site flex min-h-screen flex-col bg-mr-paper text-mr-graphite">
      {isFineBindery ? <FineBinderyHeader locale={locale} cta={false} /> : <LandingHeader workshop cta={false} />}
      <main id="contenu" className="mx-auto w-full max-w-[36rem] flex-1 px-5 py-14 sm:px-8 sm:py-20">
        <p className="mr-eyebrow">{copy.eyebrow}</p>
        <h1 className="mr-title mt-4 text-mr-ink">{copy.heading}</h1>
        <p className="mr-lead mt-6">
          {invitations && invitations.length > 0 ? copy.invitationLead : copy.createLead}
        </p>
        {error && <p role="alert" className="mr-small mt-6 border-l-2 border-mr-bordeaux pl-4 text-mr-bordeaux">{error}</p>}
        {!invitations && !error && <p role="status" className="mr-small mt-8">{copy.checking}</p>}
        {loading === "new" && <p role="status" className="mr-small mt-8">{copy.creating}</p>}
        {invitations?.length === 0 && (
          <form onSubmit={handleCreate} className="mt-10 space-y-5 border border-mr-rule-strong bg-white p-6">
            <h2 className="mr-heading text-mr-ink">{copy.formHeading}</h2>
            <label className="mr-small block font-semibold text-mr-ink">
              {copy.displayName}
              <input required minLength={2} maxLength={200} autoComplete="name" value={displayName} onChange={(event) => setDisplayName(event.target.value)}
                className="mt-2 w-full rounded-[2px] border border-mr-rule-strong bg-white px-3.5 py-3 text-[1rem] font-normal" />
            </label>
            <label className="mr-small block font-semibold text-mr-ink">
              {copy.workshopName}
              <input required minLength={2} maxLength={200} autoComplete="organization" value={workshopName} onChange={(event) => setWorkshopName(event.target.value)}
                className="mt-2 w-full rounded-[2px] border border-mr-rule-strong bg-white px-3.5 py-3 text-[1rem] font-normal" />
            </label>
            <label className="mr-small block font-semibold text-mr-ink">
              {copy.city} <span className="font-normal">{copy.optional}</span>
              <input maxLength={100} autoComplete="address-level2" value={city} onChange={(event) => setCity(event.target.value)}
                className="mt-2 w-full rounded-[2px] border border-mr-rule-strong bg-white px-3.5 py-3 text-[1rem] font-normal" />
            </label>
            <p className="mr-small text-mr-muted">{copy.note}</p>
            <button type="submit" disabled={loading !== null}
              className="inline-flex min-h-11 items-center rounded-[2px] bg-mr-ink px-6 py-3 font-semibold text-mr-paper disabled:opacity-60">
              {copy.createButton(loading === "new")}
            </button>
          </form>
        )}
        {invitations?.map((invitation) => (
          <div key={invitation.id} className="mt-10 border border-mr-rule-strong bg-white p-6">
            <h2 className="mr-heading text-mr-ink">{invitation.workshopName}</h2>
            <p className="mr-small mt-3 text-mr-muted">
              {copy.validUntil(new Date(invitation.expiresAt).toLocaleDateString(copy.dateLocale))}
            </p>
            <button
              type="button"
              disabled={loading !== null}
              onClick={() => void handleActivate(invitation.id)}
              className="mt-6 inline-flex min-h-11 items-center rounded-[2px] bg-mr-ink px-6 py-3 font-semibold text-mr-paper disabled:opacity-60"
            >
              {copy.activateButton(loading === invitation.id)}
            </button>
          </div>
        ))}
      </main>
      {isFineBindery ? <FineBinderyFooter locale={locale} /> : <LandingFooter />}
    </div>
  );
}
