/**
 * La porte d'entrée des espaces Ma Reliure — et, depuis cette session,
 * de Fine Bindery : même moteur (Supabase Auth, accessLink.ts), même mise en
 * page, un texte différent par marque plutôt qu'une seconde page.
 *
 * `/auth` servait sur les deux marques la page de Métré Build : « Create your
 * account », un nom d'entreprise, un mot de passe de huit caractères — pour
 * une personne venue confier un livre. C'est la même route, sous la marque
 * marketplace résolue par le Host (routes/auth.tsx).
 *
 * Deux publics sur Ma Reliure, choisis explicitement en haut de la page
 * plutôt que devinés :
 *
 * - **Client** : un lien de connexion par e-mail — pas de compte à créer, pas
 *   de mot de passe à retenir, et le premier lien ouvre l'espace. Un mot de
 *   passe reste possible en repli, replié sous « Vous préférez un mot de
 *   passe ? » — jamais la méthode par défaut, mais jamais bloqué non plus
 *   pour qui ne veut plus repasser par sa boîte mail à chaque connexion ;
 * - **Atelier** : un lien et un code de connexion créent aussi le
 *   compte à la première utilisation. L'espace atelier s'ouvre immédiatement ;
 *   les outils (devis, ouvrages, clients) ne dépendent d'aucune validation.
 *
 * Fine Bindery propose aussi les deux espaces, avec le même compte atelier
 * et les mêmes contrôles d'accès serveur que Ma Reliure.
 *
 * La destination ne se décide pas ici. Une fois la session ouverte, la route
 * la demande au serveur (`resolveMarketplacePostAuthDestination`).
 */
import { createContext, useContext, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { supabase } from "@/integrations/supabase/client";
import {
  ACCESS_CODE_LENGTH,
  ACCESS_LINK_RESEND_DELAY_SECONDS,
  ACCESS_LINK_VALIDITY,
  linkErrorKeyFromUrl,
  requestAccessLink,
  verifyAccessCode,
} from "@/marketplace/auth/accessLink";
import { clearPasswordRecovery, markPasswordRecovery } from "@/marketplace/auth/passwordRecovery";
import { LandingFooter, LandingHeader } from "@/marketplace/pages/landing/LandingChrome";
import {
  FineBinderyFooter,
  FineBinderyHeader,
} from "@/marketplace/pages/fineBindery/FineBinderyChrome";
import type { MarketplaceBrand } from "@/marketplace/brand/brandConfig";
import { authPageTitle } from "./authPageTitle";
import { accountCopy, type AccountCopy } from "./accountCopy";
import { savePendingWorkshopSignup } from "@/marketplace/auth/pendingWorkshopSignup";
import type { FineBinderyLocale } from "@/marketplace/i18n/fineBinderyLocale";

const labelClass = "mr-small block font-semibold text-mr-ink";
const inputClass =
  "mt-2 w-full rounded-[2px] border border-mr-rule-strong bg-white px-3.5 py-3 text-[1rem] text-mr-ink";
const submitClass =
  "mt-6 inline-flex w-full items-center justify-center rounded-[2px] bg-mr-ink px-6 py-3.5 text-[0.9375rem] font-semibold tracking-[0.01em] text-mr-paper transition-colors duration-200 hover:bg-mr-graphite disabled:opacity-60 sm:w-auto";
const textButtonClass =
  "mr-link mr-small mr-tap text-left disabled:no-underline disabled:opacity-60";

type Audience = "customer" | "binder";
/**
 * Plus de "password-signup" ici : créer un mot de passe pour un e-mail
 * arbitraire, avant toute preuve qu'on en est le titulaire, permettait
 * d'attacher un mot de passe au compte de n'importe quel client déjà connu
 * (constaté sur un compte réel — voir CODEX_HANDOFF). La création d'un mot
 * de passe se fait maintenant uniquement juste après une vérification par
 * code (CodeSignIn), sur la session que cette vérification vient d'ouvrir —
 * jamais sur un e-mail saisi à froid.
 */
type CustomerMethod = "link" | "password-signin";

/** Tout le texte qui diffère entre les deux marques — jamais deux copies de la logique au-dessus. */
interface AuthCopy {
  eyebrow: string;
  showBinderTab: boolean;
  leadLink: string;
  leadPasswordSignin: string;
  routingStatus: string;
  preferPassword: string;
  backToLink: string;
  emailLabel: string;
  requestButton: (sending: boolean) => string;
  emailSentHeading: string;
  emailSentBody: (email: string) => string;
  resendButton: (sending: boolean, wait: number) => string;
  useAnotherAddress: string;
  codeLabel: string;
  validateCodeButton: (verifying: boolean) => string;
  passwordEmailLabel: string;
  passwordLabel: string;
  signInButton: (loading: boolean) => string;
  wrongCredentials: string;
  /** Proposé juste après une connexion par code réussie — jamais avant. */
  offerPasswordHeading: string;
  offerPasswordBody: string;
  createPasswordAfterVerifyButton: (loading: boolean) => string;
  skipPasswordButton: string;
  passwordSetError: string;
}

const MA_RELIURE_COPY: AuthCopy = {
  eyebrow: "Votre espace",
  showBinderTab: true,
  leadLink:
    "Indiquez l'adresse e-mail donnée à votre atelier pour le suivi de votre projet. Nous vous envoyons un lien et un code de connexion : pas de compte à créer, pas de mot de passe à retenir.",
  leadPasswordSignin: "Connectez-vous avec le mot de passe de votre espace.",
  routingStatus: "Ouverture de votre espace…",
  preferPassword: "Vous avez déjà un mot de passe ?",
  backToLink: "Revenir au lien de connexion par e-mail",
  emailLabel: "Adresse e-mail",
  requestButton: (sending) => (sending ? "Envoi…" : "Recevoir mon lien et mon code de connexion"),
  emailSentHeading: "E-mail envoyé",
  emailSentBody: (email) =>
    `Un lien et un code de connexion sont partis vers ${email}. Cliquez le lien, ou saisissez le code ci-dessous — les deux sont valables ${ACCESS_LINK_VALIDITY}. S'il n'arrive pas d'ici quelques minutes, regardez dans les courriers indésirables.`,
  resendButton: (sending, wait) =>
    wait > 0 ? `Renvoyer (dans ${wait} s)` : sending ? "Envoi…" : "Renvoyer l'e-mail",
  useAnotherAddress: "Utiliser une autre adresse",
  codeLabel: "Ou saisissez le code reçu par e-mail",
  validateCodeButton: (verifying) => (verifying ? "Vérification…" : "Valider le code"),
  passwordEmailLabel: "Adresse e-mail",
  passwordLabel: "Mot de passe",
  signInButton: (loading) => (loading ? "Connexion…" : "Se connecter"),
  wrongCredentials: "Adresse e-mail ou mot de passe incorrect.",
  offerPasswordHeading: "Créer un mot de passe pour la prochaine fois ?",
  offerPasswordBody:
    "Facultatif : vous n'aurez alors plus besoin de repasser par votre boîte mail à chaque connexion.",
  createPasswordAfterVerifyButton: (loading) => (loading ? "Création…" : "Créer mon mot de passe"),
  skipPasswordButton: "Continuer sans mot de passe",
  passwordSetError: "Le mot de passe n'a pas pu être enregistré. Réessayez dans un instant.",
};

/** Textes anglais des deux espaces Fine Bindery. */
const FINE_BINDERY_COPY_EN: AuthCopy = {
  eyebrow: "Your space",
  showBinderTab: true,
  leadLink:
    "Enter the email address you used to present your book. We'll send you a sign-in link and code — no account to create, no password to remember.",
  leadPasswordSignin: "Sign in with your space's password.",
  routingStatus: "Opening your space…",
  preferPassword: "Already have a password?",
  backToLink: "Back to the email sign-in link",
  emailLabel: "Email address",
  requestButton: (sending) => (sending ? "Sending…" : "Send my sign-in link and code"),
  emailSentHeading: "Email sent",
  emailSentBody: (email) =>
    `A sign-in link and code were sent to ${email}. Click the link, or enter the code below — both are valid for ${ACCESS_LINK_VALIDITY === "une heure" ? "one hour" : ACCESS_LINK_VALIDITY}. If it doesn't arrive within a few minutes, check your spam folder.`,
  resendButton: (sending, wait) =>
    wait > 0 ? `Resend (in ${wait}s)` : sending ? "Sending…" : "Resend the email",
  useAnotherAddress: "Use a different address",
  codeLabel: "Or enter the code from the email",
  validateCodeButton: (verifying) => (verifying ? "Verifying…" : "Verify the code"),
  passwordEmailLabel: "Email address",
  passwordLabel: "Password",
  signInButton: (loading) => (loading ? "Signing in…" : "Sign in"),
  wrongCredentials: "Incorrect email or password.",
  offerPasswordHeading: "Create a password for next time?",
  offerPasswordBody: "Optional — you won't need to check your inbox again to sign in.",
  createPasswordAfterVerifyButton: (loading) => (loading ? "Creating…" : "Create my password"),
  skipPasswordButton: "Continue without a password",
  passwordSetError: "The password could not be saved. Please try again in a moment.",
};

const FINE_BINDERY_COPY: Record<FineBinderyLocale, AuthCopy> = {
  en: FINE_BINDERY_COPY_EN,
  fr: {
    ...FINE_BINDERY_COPY_EN,
    eyebrow: "Votre espace",
    leadLink: "Indiquez l’adresse e-mail utilisée pour présenter votre livre. Nous vous envoyons un lien et un code de connexion.",
    leadPasswordSignin: "Connectez-vous avec le mot de passe de votre espace.",
    routingStatus: "Ouverture de votre espace…",
    preferPassword: "Vous avez déjà un mot de passe ?",
    backToLink: "Revenir au lien de connexion par e-mail",
    emailLabel: "Adresse e-mail",
    requestButton: (sending) => (sending ? "Envoi…" : "Recevoir mon lien et mon code"),
    emailSentHeading: "E-mail envoyé",
    emailSentBody: (email) => `Un lien et un code ont été envoyés à ${email}. Ils restent valables une heure. Pensez à vérifier les courriers indésirables.`,
    resendButton: (sending, wait) => wait > 0 ? `Renvoyer (dans ${wait} s)` : sending ? "Envoi…" : "Renvoyer l’e-mail",
    useAnotherAddress: "Utiliser une autre adresse",
    codeLabel: "Ou saisissez le code reçu par e-mail",
    validateCodeButton: (verifying) => (verifying ? "Vérification…" : "Valider le code"),
    passwordEmailLabel: "Adresse e-mail",
    passwordLabel: "Mot de passe",
    signInButton: (loading) => (loading ? "Connexion…" : "Se connecter"),
    wrongCredentials: "Adresse e-mail ou mot de passe incorrect.",
    offerPasswordHeading: "Créer un mot de passe pour la prochaine fois ?",
    offerPasswordBody: "Facultatif : vous pourrez ensuite vous connecter sans ouvrir votre boîte mail.",
    createPasswordAfterVerifyButton: (loading) => (loading ? "Création…" : "Créer mon mot de passe"),
    skipPasswordButton: "Continuer sans mot de passe",
    passwordSetError: "Le mot de passe n’a pas pu être enregistré. Réessayez dans un instant.",
  },
  de: {
    ...FINE_BINDERY_COPY_EN,
    eyebrow: "Ihr Bereich",
    leadLink: "Geben Sie die E-Mail-Adresse an, mit der Sie Ihr Buch vorgestellt haben. Wir senden Ihnen einen Anmeldelink und einen Code.",
    leadPasswordSignin: "Melden Sie sich mit dem Passwort Ihres Bereichs an.",
    routingStatus: "Ihr Bereich wird geöffnet…", preferPassword: "Sie haben bereits ein Passwort?", backToLink: "Zurück zum Anmeldelink per E-Mail", emailLabel: "E-Mail-Adresse",
    requestButton: (sending) => sending ? "Wird gesendet…" : "Anmeldelink und Code senden", emailSentHeading: "E-Mail gesendet",
    emailSentBody: (email) => `Ein Anmeldelink und ein Code wurden an ${email} gesendet. Beide sind eine Stunde gültig. Prüfen Sie auch den Spam-Ordner.`,
    resendButton: (sending, wait) => wait > 0 ? `Erneut senden (in ${wait} s)` : sending ? "Wird gesendet…" : "E-Mail erneut senden",
    useAnotherAddress: "Andere Adresse verwenden", codeLabel: "Oder den Code aus der E-Mail eingeben",
    validateCodeButton: (verifying) => verifying ? "Wird geprüft…" : "Code bestätigen", passwordEmailLabel: "E-Mail-Adresse", passwordLabel: "Passwort",
    signInButton: (loading) => loading ? "Anmeldung…" : "Anmelden", wrongCredentials: "E-Mail-Adresse oder Passwort ist falsch.",
    offerPasswordHeading: "Passwort für die nächste Anmeldung erstellen?", offerPasswordBody: "Optional: Danach müssen Sie zum Anmelden nicht mehr Ihr Postfach öffnen.",
    createPasswordAfterVerifyButton: (loading) => loading ? "Wird erstellt…" : "Passwort erstellen", skipPasswordButton: "Ohne Passwort fortfahren",
    passwordSetError: "Das Passwort konnte nicht gespeichert werden. Bitte versuchen Sie es erneut.",
  },
  it: {
    ...FINE_BINDERY_COPY_EN,
    eyebrow: "Il tuo spazio",
    leadLink: "Inserisci l’indirizzo e-mail usato per presentare il libro. Ti invieremo un link e un codice di accesso.", leadPasswordSignin: "Accedi con la password del tuo spazio.",
    routingStatus: "Apertura dello spazio…", preferPassword: "Hai già una password?", backToLink: "Torna al link di accesso via e-mail",
    emailLabel: "Indirizzo e-mail", requestButton: (sending) => sending ? "Invio…" : "Invia link e codice", emailSentHeading: "E-mail inviata",
    emailSentBody: (email) => `Un link e un codice sono stati inviati a ${email}. Sono validi per un’ora. Controlla anche la cartella spam.`,
    resendButton: (sending, wait) => wait > 0 ? `Reinvia (tra ${wait} s)` : sending ? "Invio…" : "Reinvia l’e-mail", useAnotherAddress: "Usa un altro indirizzo",
    codeLabel: "Oppure inserisci il codice ricevuto", validateCodeButton: (verifying) => verifying ? "Verifica…" : "Conferma il codice", passwordEmailLabel: "Indirizzo e-mail", passwordLabel: "Password",
    signInButton: (loading) => loading ? "Accesso…" : "Accedi", wrongCredentials: "E-mail o password errata.", offerPasswordHeading: "Creare una password per il prossimo accesso?",
    offerPasswordBody: "Facoltativo: non dovrai più aprire la posta per accedere.", createPasswordAfterVerifyButton: (loading) => loading ? "Creazione…" : "Crea la password",
    skipPasswordButton: "Continua senza password", passwordSetError: "Impossibile salvare la password. Riprova tra poco.",
  },
  es: {
    ...FINE_BINDERY_COPY_EN,
    eyebrow: "Tu espacio",
    leadLink: "Introduce el correo utilizado para presentar tu libro. Te enviaremos un enlace y un código de acceso.", leadPasswordSignin: "Accede con la contraseña de tu espacio.",
    routingStatus: "Abriendo tu espacio…", preferPassword: "¿Ya tienes contraseña?", backToLink: "Volver al enlace por correo",
    emailLabel: "Correo electrónico", requestButton: (sending) => sending ? "Enviando…" : "Enviar enlace y código", emailSentHeading: "Correo enviado",
    emailSentBody: (email) => `Se han enviado un enlace y un código a ${email}. Son válidos durante una hora. Revisa también la carpeta de spam.`,
    resendButton: (sending, wait) => wait > 0 ? `Reenviar (en ${wait} s)` : sending ? "Enviando…" : "Reenviar correo", useAnotherAddress: "Usar otra dirección",
    codeLabel: "O introduce el código recibido", validateCodeButton: (verifying) => verifying ? "Verificando…" : "Confirmar código", passwordEmailLabel: "Correo electrónico", passwordLabel: "Contraseña",
    signInButton: (loading) => loading ? "Accediendo…" : "Acceder", wrongCredentials: "Correo o contraseña incorrectos.", offerPasswordHeading: "¿Crear una contraseña para la próxima vez?",
    offerPasswordBody: "Opcional: después no tendrás que abrir el correo para acceder.", createPasswordAfterVerifyButton: (loading) => loading ? "Creando…" : "Crear contraseña",
    skipPasswordButton: "Continuar sin contraseña", passwordSetError: "No se pudo guardar la contraseña. Inténtalo de nuevo.",
  },
};

/**
 * Côté atelier, une vraie porte d'entrée : « Se connecter » (e-mail et mot de
 * passe, avec « Mot de passe oublié ? » qui passe par le lien et le code) et
 * « Créer mon compte » (nom, atelier, ville, e-mail, mot de passe, conditions).
 * L'inscription ne crée le mot de passe qu'après la vérification du code — voir
 * WorkshopSignup —, et /activer-mon-atelier reprend le reste pour créer l'atelier.
 * Côté client, rien ne change : un lien et un code, pas de compte à créer.
 */
export type BinderView = "signin" | "signup" | "link" | "recover";

/**
 * Les textes de compte et la langue à garder dans le lien de retour, partagés
 * par les sous-composants (lien, code, inscription) sans les passer de main en main.
 */
const AuthPageContext = createContext<{ a: AccountCopy; redirectLocale?: FineBinderyLocale }>({
  a: accountCopy("MA_RELIURE"),
});

const ACCOUNT_TABS = ["signin", "signup"] as const;

export function MaReliureAuthPage({
  brand,
  fineBinderyLocale = "en",
  initialAudience,
  initialBinderView = "signin",
  recoverPassword = false,
  accessError,
  routing,
  onSignedIn,
}: {
  brand: MarketplaceBrand;
  fineBinderyLocale?: FineBinderyLocale;
  initialAudience: Audience;
  initialBinderView?: BinderView;
  /** Retour par le lien de « Mot de passe oublié ? » : la session est ouverte, on propose le nouveau mot de passe. */
  recoverPassword?: boolean;
  accessError: string | null;
  routing: boolean;
  onSignedIn: (audience: Audience) => Promise<void>;
}) {
  const t = brand === "FINE_BINDERY" ? FINE_BINDERY_COPY[fineBinderyLocale] : MA_RELIURE_COPY;
  const a = accountCopy(brand, fineBinderyLocale);
  const context = { a, redirectLocale: brand === "FINE_BINDERY" ? fineBinderyLocale : undefined };

  // Lu une fois, avant que le client Supabase ne nettoie l'adresse.
  const [linkProblem, setLinkProblem] = useState<"linkExpired" | "linkFailed" | null>(() =>
    typeof window === "undefined"
      ? null
      : linkErrorKeyFromUrl(window.location.hash, window.location.search),
  );
  const [audience, setAudience] = useState<Audience>(recoverPassword ? "binder" : initialAudience);
  const [customerMethod, setCustomerMethod] = useState<CustomerMethod>("link");
  const [binderView, setBinderView] = useState<BinderView>(recoverPassword ? "recover" : initialBinderView);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const alert = accessError ?? (linkProblem ? a.messages[linkProblem] : null);
  // L'onglet suit l'espace choisi, y compris quand on passe de Client à Atelier sur la page (revue #165).
  useEffect(() => { document.title = authPageTitle(brand, audience === "binder" ? "binder" : "customer", fineBinderyLocale); }, [brand, audience, fineBinderyLocale]);

  const binderHeading =
    recoverPassword ? a.newPasswordHeading
    : binderView === "signup" ? a.signupHeading
    : binderView === "link" ? a.linkHeading
    : binderView === "recover" ? a.recoverHeading
    : a.signinHeading;
  const binderLead =
    recoverPassword ? a.newPasswordBody
    : binderView === "signup" ? a.signupLead
    : binderView === "link" ? a.linkLead
    : binderView === "recover" ? a.recoverLead
    : a.signinLead;
  const showTabs = audience === "binder" && (binderView === "signin" || binderView === "signup");

  // Motif d'onglets accessible : flèches gauche/droite, Début, Fin ; le focus suit l'onglet choisi.
  function handleTabKey(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const last = ACCOUNT_TABS.length - 1;
    const next =
      event.key === "ArrowRight" ? (index === last ? 0 : index + 1)
      : event.key === "ArrowLeft" ? (index === 0 ? last : index - 1)
      : event.key === "Home" ? 0
      : event.key === "End" ? last
      : null;
    if (next === null) return;
    event.preventDefault();
    setBinderView(ACCOUNT_TABS[next]);
    tabRefs.current[next]?.focus();
  }

  return (
    <AuthPageContext.Provider value={context}>
    <div className="mr-site flex min-h-screen flex-col bg-mr-paper text-mr-graphite">
      {/* Côté atelier, l'en-tête ne propose pas « Présenter mon livre » (parcours atelier, revue #162). */}
      {brand === "FINE_BINDERY" ? <FineBinderyHeader locale={fineBinderyLocale} cta={audience !== "binder"} /> : <LandingHeader workshop={audience === "binder"} cta={audience !== "binder"} />}
      <main id="contenu" className="mx-auto w-full max-w-[64rem] flex-1 px-5 py-12 sm:px-8 sm:py-16">
        <div className="grid gap-12 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-16">
          <section className="max-w-[34rem]">
            <p className="mr-eyebrow">{t.eyebrow}</p>
            <h1 className="mr-title mt-4 text-mr-ink">
              {audience === "binder" ? binderHeading : a.customerHeading}
            </h1>

            {showTabs && (
              <div className="mt-8 flex border-b border-mr-rule-strong" role="tablist" aria-label={a.tabsLabel}>
                {ACCOUNT_TABS.map((view, index) => (
                  <button
                    key={view}
                    ref={(element) => { tabRefs.current[index] = element; }}
                    id={`mr-account-tab-${view}`}
                    type="button"
                    role="tab"
                    aria-selected={binderView === view}
                    aria-controls="mr-account-panel"
                    tabIndex={binderView === view ? 0 : -1}
                    className={accountTabClass(binderView === view)}
                    onClick={() => setBinderView(view)}
                    onKeyDown={(event) => handleTabKey(event, index)}
                  >
                    {view === "signin" ? a.signinTab : a.signupTab}
                  </button>
                ))}
              </div>
            )}

            <p className="mr-lead mt-6">
              {audience === "binder"
                ? binderLead
                : customerMethod === "link"
                  ? t.leadLink
                  : t.leadPasswordSignin}
            </p>

            {alert && (
              <p role="alert" className="mr-small mt-8 border-l-2 border-mr-bordeaux pl-4 text-mr-bordeaux">
                {alert}
              </p>
            )}
            {routing && (
              <p role="status" className="mr-small mt-8 text-mr-muted">
                {t.routingStatus}
              </p>
            )}

            <div
              className="mt-8"
              {...(showTabs
                ? { id: "mr-account-panel", role: "tabpanel", "aria-labelledby": `mr-account-tab-${binderView}` }
                : {})}
            >
              {audience === "binder" && recoverPassword ? (
                <SetPasswordAfterVerification
                  t={t}
                  recovery
                  standalone
                  onSignedIn={() => {
                    clearPasswordRecovery();
                    return onSignedIn("binder");
                  }}
                />
              ) : audience === "customer" ? (
                customerMethod === "link" ? (
                  <>
                    <LinkSignIn t={t} onSent={() => setLinkProblem(null)} onSignedIn={() => onSignedIn("customer")} />
                    <p className="mt-8 border-t border-mr-rule pt-6">
                      <button type="button" className={textButtonClass} onClick={() => setCustomerMethod("password-signin")}>
                        {t.preferPassword}
                      </button>
                    </p>
                  </>
                ) : (
                  <>
                    <PasswordSignIn t={t} onSignedIn={() => onSignedIn("customer")} />
                    <p className="mt-6 border-t border-mr-rule pt-6">
                      <button type="button" className={textButtonClass} onClick={() => setCustomerMethod("link")}>
                        {t.backToLink}
                      </button>
                    </p>
                  </>
                )
              ) : binderView === "signin" ? (
                <>
                  <PasswordSignIn t={t} onSignedIn={() => onSignedIn("binder")} />
                  <div className="mt-6 flex flex-wrap gap-x-8 gap-y-2">
                    <button type="button" className={textButtonClass} onClick={() => setBinderView("recover")}>
                      {a.forgotPassword}
                    </button>
                    <button type="button" className={textButtonClass} onClick={() => setBinderView("link")}>
                      {a.useLinkInstead}
                    </button>
                  </div>
                  <p className="mr-small mt-8 border-t border-mr-rule pt-6">
                    {a.noAccountPrompt}{" "}
                    <button type="button" className="mr-link font-semibold" onClick={() => setBinderView("signup")}>
                      {a.noAccountAction}
                    </button>
                  </p>
                </>
              ) : binderView === "signup" ? (
                <>
                  <WorkshopSignup t={t} onSent={() => setLinkProblem(null)} onSignedIn={() => onSignedIn("binder")} />
                  <p className="mr-small mt-8 border-t border-mr-rule pt-6">
                    {a.haveAccountPrompt}{" "}
                    <button type="button" className="mr-link font-semibold" onClick={() => setBinderView("signin")}>
                      {a.haveAccountAction}
                    </button>
                  </p>
                </>
              ) : binderView === "recover" ? (
                <>
                  <LinkSignIn
                    key="recover"
                    t={t}
                    space="atelier"
                    recovery
                    onSent={(email) => {
                      setLinkProblem(null);
                      // Si la personne revient par le lien plutôt que par le code, /auth le saura.
                      markPasswordRecovery(email);
                    }}
                    onSignedIn={() => {
                      clearPasswordRecovery();
                      return onSignedIn("binder");
                    }}
                  />
                  <p className="mt-6">
                    <button type="button" className={textButtonClass} onClick={() => setBinderView("signin")}>
                      {a.backToPassword}
                    </button>
                  </p>
                </>
              ) : (
                <>
                  <LinkSignIn key="link" t={t} space="atelier" onSent={() => setLinkProblem(null)} onSignedIn={() => onSignedIn("binder")} />
                  <p className="mt-6">
                    <button type="button" className={textButtonClass} onClick={() => setBinderView("signin")}>
                      {a.backToPassword}
                    </button>
                  </p>
                </>
              )}
            </div>

            {t.showBinderTab && (
              <p className="mr-small mt-10 text-mr-muted">
                {audience === "binder" ? a.toCustomerPrompt : a.toBinderPrompt}{" "}
                <button
                  type="button"
                  className="mr-link font-semibold text-mr-ink"
                  onClick={() => setAudience(audience === "binder" ? "customer" : "binder")}
                >
                  {audience === "binder" ? a.toCustomerAction : a.toBinderAction}
                </button>
              </p>
            )}
          </section>

          <aside className="h-fit border border-mr-rule-strong bg-white p-6 sm:p-7 lg:mt-24">
            {audience === "binder" ? (
              <>
                <h2 className="mr-heading text-mr-ink">{a.perksHeading}</h2>
                <ul className="mt-5 space-y-3">
                  {a.perks.map((perk) => (
                    <li key={perk} className="mr-body flex gap-3">
                      <span aria-hidden="true" className="mt-[0.6em] h-1.5 w-1.5 shrink-0 rounded-full bg-mr-bordeaux" />
                      <span>{perk}</span>
                    </li>
                  ))}
                </ul>
                <p className="mr-small mt-6 border-t border-mr-rule pt-5 text-mr-muted">{a.perksNote}</p>
              </>
            ) : (
              <>
                <h2 className="mr-heading text-mr-ink">{a.customerAsideHeading}</h2>
                <p className="mr-body mt-4">{a.customerAsideBody}</p>
              </>
            )}
          </aside>
        </div>
      </main>
      {brand === "FINE_BINDERY" ? <FineBinderyFooter locale={fineBinderyLocale} /> : <LandingFooter />}
    </div>
    </AuthPageContext.Provider>
  );
}

const accountTabClass = (active: boolean) =>
  `mr-tap -mb-px border-b-2 px-1 py-3 mr-[1.75rem] text-[0.9375rem] font-semibold transition-colors duration-200 ${
    active ? "border-mr-ink text-mr-ink" : "border-transparent text-mr-muted hover:text-mr-ink"
  }`;

/**
 * Inscription atelier. Le mot de passe saisi ici reste en mémoire et n'est
 * enregistré qu'après la vérification du code, par `updateUser` sur la session
 * que ce code vient d'ouvrir (voir authPasswordSignupContract.test.ts) : jamais
 * de `signUp` sur un e-mail saisi à froid. Le nom, l'atelier et la ville sont
 * gardés (sans le mot de passe) pour /activer-mon-atelier, qui crée l'atelier.
 */
function WorkshopSignup({
  t,
  onSent,
  onSignedIn,
}: {
  t: AuthCopy;
  onSent: () => void;
  onSignedIn: () => Promise<void>;
}) {
  const { a, redirectLocale } = useContext(AuthPageContext);
  const [displayName, setDisplayName] = useState("");
  const [workshopName, setWorkshopName] = useState("");
  const [city, setCity] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [wait, setWait] = useState(0);
  const [code, setCode] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [passwordFailed, setPasswordFailed] = useState(false);

  useEffect(() => {
    if (wait <= 0) return;
    const timer = window.setTimeout(() => setWait((seconds) => seconds - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [wait]);

  async function send(address: string) {
    setSending(true);
    setProblem(null);
    const result = await requestAccessLink(supabase.auth, address, window.location.origin, "atelier", redirectLocale);
    setSending(false);
    if (!result.ok) {
      setProblem(a.messages[result.key]);
      return;
    }
    setSentTo(address.trim());
    setWait(ACCESS_LINK_RESEND_DELAY_SECONDS);
    onSent();
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    // Rangé sous cette adresse : /activer-mon-atelier ne le reprend que pour la session qui l'a vérifiée.
    savePendingWorkshopSignup(email, { displayName, workshopName, city });
    void send(email);
  }

  async function handleVerify(event: FormEvent) {
    event.preventDefault();
    if (!sentTo) return;
    setVerifying(true);
    setProblem(null);
    const result = await verifyAccessCode(supabase.auth, sentTo, code);
    if (!result.ok) {
      setVerifying(false);
      setProblem(a.messages[result.key]);
      return;
    }
    const { error: updateError } = await supabase.auth.updateUser({ password });
    setVerifying(false);
    if (updateError) {
      // Le compte est vérifié et la session ouverte : seul le mot de passe manque.
      // On le dit, sans bloquer l'accès à l'atelier.
      setPasswordFailed(true);
      return;
    }
    await onSignedIn();
  }

  if (passwordFailed) {
    return (
      <div>
        <p role="alert" className="mr-small border-l-2 border-mr-bordeaux pl-4 text-mr-bordeaux">
          {t.passwordSetError}
        </p>
        <button type="button" className={submitClass} onClick={() => void onSignedIn()}>
          {a.continueButton}
        </button>
      </div>
    );
  }

  if (sentTo) {
    return (
      <form onSubmit={(event) => void handleVerify(event)}>
        <h2 className="mr-heading text-mr-ink">{a.verifyHeading}</h2>
        <p role="status" className="mr-body mt-3">
          {a.verifyBody(sentTo)}
        </p>
        <label htmlFor="mr-signup-code" className={`${labelClass} mt-6`}>
          {t.codeLabel}
        </label>
        <input
          id="mr-signup-code"
          // L'écran vient de remplacer le formulaire : le focus va au code (revue Codex de #232).
          autoFocus
          type="text"
          required
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete="one-time-code"
          maxLength={ACCESS_CODE_LENGTH}
          placeholder={"•".repeat(ACCESS_CODE_LENGTH)}
          value={code}
          onChange={(event) => setCode(event.target.value.replace(/[^0-9]/g, ""))}
          className={`${inputClass} tracking-[0.3em]`}
        />
        {problem && (
          <p role="alert" className="mr-small mt-3 text-mr-bordeaux">
            {problem}
          </p>
        )}
        <button type="submit" disabled={verifying || code.trim() === ""} className={submitClass}>
          {a.verifyButton(verifying)}
        </button>
        <div className="mt-6 flex flex-wrap gap-x-8 gap-y-2">
          <button type="button" className={textButtonClass} disabled={sending || wait > 0} onClick={() => void send(sentTo)}>
            {t.resendButton(sending, wait)}
          </button>
          <button
            type="button"
            className={textButtonClass}
            onClick={() => {
              setSentTo(null);
              setCode("");
              setProblem(null);
            }}
          >
            {a.changeAddress}
          </button>
        </div>
      </form>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <label htmlFor="mr-signup-name" className={labelClass}>{a.displayNameLabel}</label>
          <input id="mr-signup-name" required minLength={2} maxLength={200} autoComplete="name"
            value={displayName} onChange={(event) => setDisplayName(event.target.value)} className={inputClass} />
        </div>
        <div>
          <label htmlFor="mr-signup-workshop" className={labelClass}>{a.workshopNameLabel}</label>
          <input id="mr-signup-workshop" required minLength={2} maxLength={200} autoComplete="organization"
            value={workshopName} onChange={(event) => setWorkshopName(event.target.value)} className={inputClass} />
        </div>
      </div>
      <div>
        <label htmlFor="mr-signup-city" className={labelClass}>
          {a.cityLabel} <span className="font-normal text-mr-muted">{a.optional}</span>
        </label>
        <input id="mr-signup-city" maxLength={100} autoComplete="address-level2"
          value={city} onChange={(event) => setCity(event.target.value)} className={inputClass} />
      </div>
      <div>
        <label htmlFor="mr-signup-email" className={labelClass}>{t.emailLabel}</label>
        <input id="mr-signup-email" type="email" required autoComplete="email" inputMode="email"
          value={email} onChange={(event) => setEmail(event.target.value)} className={inputClass} />
      </div>
      <div>
        <label htmlFor="mr-signup-password" className={labelClass}>{a.newPasswordLabel}</label>
        <div className="relative">
          <input id="mr-signup-password" type={showPassword ? "text" : "password"} required minLength={8}
            autoComplete="new-password" aria-describedby="mr-signup-password-hint"
            value={password} onChange={(event) => setPassword(event.target.value)} className={`${inputClass} pr-24`} />
          <button type="button" className="mr-small absolute right-3 top-1/2 mt-1 -translate-y-1/2 font-semibold text-mr-ink underline-offset-4 hover:underline"
            aria-pressed={showPassword} onClick={() => setShowPassword((shown) => !shown)}>
            {showPassword ? a.hidePassword : a.showPassword}
          </button>
        </div>
        <p id="mr-signup-password-hint" className="mr-small mt-2 text-mr-muted">{a.passwordHint}</p>
      </div>
      <label className="mr-small flex items-start gap-3 text-mr-graphite">
        <input type="checkbox" required checked={accepted} onChange={(event) => setAccepted(event.target.checked)}
          className="mt-1 h-4 w-4 shrink-0 accent-[var(--mr-ink,#1a1714)]" />
        <span>
          {a.acceptPrefix}{" "}
          <a href={a.termsHref} className="mr-link" target="_blank" rel="noreferrer">{a.termsLabel}</a>{" "}
          {a.and}{" "}
          <a href={a.privacyHref} className="mr-link" target="_blank" rel="noreferrer">{a.privacyLabel}</a>.
        </span>
      </label>
      {problem && (
        <p role="alert" className="mr-small text-mr-bordeaux">
          {problem}
        </p>
      )}
      <button type="submit" disabled={sending} className={submitClass}>
        {a.signupButton(sending)}
      </button>
    </form>
  );
}

function LinkSignIn({
  t,
  space,
  recovery = false,
  onSent,
  onSignedIn,
}: {
  t: AuthCopy;
  space?: "atelier";
  /** « Mot de passe oublié ? » : après le code, le choix du mot de passe parle de remplacement. */
  recovery?: boolean;
  onSent: (email: string) => void;
  onSignedIn: () => Promise<void>;
}) {
  const { a, redirectLocale } = useContext(AuthPageContext);
  const [email, setEmail] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [wait, setWait] = useState(0);

  useEffect(() => {
    if (wait <= 0) return;
    const timer = window.setTimeout(() => setWait((seconds) => seconds - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [wait]);

  async function send(address: string) {
    setSending(true);
    setProblem(null);
    const result = await requestAccessLink(supabase.auth, address, window.location.origin, space, redirectLocale);
    setSending(false);
    if (!result.ok) {
      setProblem(a.messages[result.key]);
      return;
    }
    setSentTo(address.trim());
    setWait(ACCESS_LINK_RESEND_DELAY_SECONDS);
    onSent(address.trim());
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    void send(email);
  }

  if (sentTo) {
    return (
      <div>
        <h2 className="mr-heading text-mr-ink">{t.emailSentHeading}</h2>
        <p role="status" className="mr-body mt-3">
          {t.emailSentBody(sentTo)}
        </p>
        {problem && (
          <p role="alert" className="mr-small mt-3 text-mr-bordeaux">
            {problem}
          </p>
        )}
        <div className="mt-6 flex flex-wrap gap-x-8 gap-y-2">
          <button
            type="button"
            className={textButtonClass}
            disabled={sending || wait > 0}
            onClick={() => void send(sentTo)}
          >
            {t.resendButton(sending, wait)}
          </button>
          <button
            type="button"
            className={textButtonClass}
            onClick={() => {
              setSentTo(null);
              setProblem(null);
            }}
          >
            {t.useAnotherAddress}
          </button>
        </div>

        <div className="mt-8 border-t border-mr-rule pt-6">
          <CodeSignIn t={t} email={sentTo} recovery={recovery} onSignedIn={onSignedIn} />
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit}>
      <label htmlFor="mr-auth-email" className={labelClass}>
        {t.emailLabel}
      </label>
      <input
        id="mr-auth-email"
        type="email"
        required
        autoComplete="email"
        inputMode="email"
        value={email}
        onChange={(event) => setEmail(event.target.value)}
        className={inputClass}
      />
      {problem && (
        <p role="alert" className="mr-small mt-3 text-mr-bordeaux">
          {problem}
        </p>
      )}
      <button type="submit" disabled={sending} className={submitClass}>
        {t.requestButton(sending)}
      </button>
    </form>
  );
}

/**
 * Le code vit dans le même e-mail que le lien (§ accessLink.ts) — jamais un
 * second envoi. Il sert quand le lien n'ouvre rien : messagerie qui
 * pré-visite les liens, redirection vers une autre application sur mobile,
 * client mail qui bloque l'ouverture.
 */
function CodeSignIn({
  t,
  email,
  recovery = false,
  onSignedIn,
}: {
  t: AuthCopy;
  email: string;
  recovery?: boolean;
  onSignedIn: () => Promise<void>;
}) {
  const { a } = useContext(AuthPageContext);
  const [code, setCode] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // Le code vient de vérifier que cette personne tient bien la boîte mail —
  // c'est le seul instant où proposer un mot de passe est sûr : la session
  // qui vient de s'ouvrir est celle de cet e-mail précis, jamais un autre
  // saisi à froid (voir la note sur CustomerMethod plus haut).
  const [verified, setVerified] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setVerifying(true);
    setProblem(null);
    const result = await verifyAccessCode(supabase.auth, email, code);
    setVerifying(false);
    if (!result.ok) {
      setProblem(a.messages[result.key]);
      return;
    }
    setVerified(true);
  }

  if (verified) {
    return <SetPasswordAfterVerification t={t} recovery={recovery} onSignedIn={onSignedIn} />;
  }

  return (
    <form onSubmit={handleSubmit}>
      <label htmlFor="mr-auth-code" className={labelClass}>
        {t.codeLabel}
      </label>
      <input
        id="mr-auth-code"
        // Affiché juste après l'envoi : le focus va au code (revue Codex de #232).
        autoFocus
        type="text"
        required
        inputMode="numeric"
        pattern="[0-9]*"
        autoComplete="one-time-code"
        maxLength={ACCESS_CODE_LENGTH}
        placeholder={"•".repeat(ACCESS_CODE_LENGTH)}
        value={code}
        onChange={(event) => setCode(event.target.value.replace(/[^0-9]/g, ""))}
        className={`${inputClass} tracking-[0.3em]`}
      />
      {problem && (
        <p role="alert" className="mr-small mt-3 text-mr-bordeaux">
          {problem}
        </p>
      )}
      <button type="submit" disabled={verifying || code.trim() === ""} className={submitClass}>
        {t.validateCodeButton(verifying)}
      </button>
    </form>
  );
}

/**
 * `updateUser` agit uniquement sur la session déjà ouverte par le code
 * qu'on vient de vérifier — contrairement à `signUp`, aucun e-mail n'est
 * pris en entrée, donc aucun compte tiers ne peut jamais être ciblé.
 * Facultatif : « Continuer sans mot de passe » garde le lien magique comme
 * seule méthode, ce qui reste très bien.
 */
function SetPasswordAfterVerification({
  t,
  recovery = false,
  standalone = false,
  onSignedIn,
}: {
  t: AuthCopy;
  /** Mot de passe oublié : on remplace l'ancien, avec des libellés qui le disent. */
  recovery?: boolean;
  /** Seul contenu de la page (retour par le lien) : le titre de la page tient déjà lieu d'en-tête. */
  standalone?: boolean;
  onSignedIn: () => Promise<void>;
}) {
  const { a } = useContext(AuthPageContext);
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError(null);
    const { error: updateError } = await supabase.auth.updateUser({ password });
    setLoading(false);
    if (updateError) {
      setError(t.passwordSetError);
      return;
    }
    await onSignedIn();
  }

  return (
    <form onSubmit={handleSubmit}>
      {!standalone && (
        <>
          <h2 className="mr-heading text-mr-ink">{recovery ? a.newPasswordHeading : t.offerPasswordHeading}</h2>
          <p className="mr-body mt-2">{recovery ? a.newPasswordBody : t.offerPasswordBody}</p>
        </>
      )}
      <div className={standalone ? "" : "mt-5"}>
        <label htmlFor="mr-auth-new-password" className={labelClass}>
          {t.passwordLabel}
        </label>
        <input
          id="mr-auth-new-password"
          autoFocus
          type="password"
          required
          minLength={8}
          autoComplete="new-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          className={inputClass}
        />
      </div>
      {error && (
        <p role="alert" className="mr-small mt-3 text-mr-bordeaux">
          {error}
        </p>
      )}
      <div className="mt-6 flex flex-wrap items-center gap-x-8 gap-y-3">
        <button type="submit" disabled={loading} className={submitClass}>
          {recovery ? a.saveNewPasswordButton(loading) : t.createPasswordAfterVerifyButton(loading)}
        </button>
        <button
          type="button"
          className={textButtonClass}
          disabled={loading}
          onClick={() => void onSignedIn()}
        >
          {recovery ? a.laterButton : t.skipPasswordButton}
        </button>
      </div>
    </form>
  );
}

function PasswordSignIn({ t, onSignedIn }: { t: AuthCopy; onSignedIn: () => Promise<void> }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError(null);
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    setLoading(false);
    if (signInError) {
      setError(t.wrongCredentials);
      return;
    }
    await onSignedIn();
  }

  return (
    <form onSubmit={handleSubmit}>
      <div className="space-y-5">
        <div>
          <label htmlFor="mr-auth-password-email" className={labelClass}>
            {t.passwordEmailLabel}
          </label>
          <input
            id="mr-auth-password-email"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="mr-auth-password" className={labelClass}>
            {t.passwordLabel}
          </label>
          <input
            id="mr-auth-password"
            type="password"
            required
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className={inputClass}
          />
        </div>
      </div>
      {error && (
        <p role="alert" className="mr-small mt-3 text-mr-bordeaux">
          {error}
        </p>
      )}
      <button type="submit" disabled={loading} className={submitClass}>
        {t.signInButton(loading)}
      </button>
    </form>
  );
}
