/**
 * Textes de la connexion et de l'inscription atelier (onglets « Se connecter » /
 * « Créer mon compte »), par marque et par langue. Séparés de MaReliureAuthPage
 * pour que la page garde sa logique lisible ; le reste des textes (lien et code
 * par e-mail, espace client) reste dans AuthCopy.
 */
import type { MarketplaceBrand } from "@/marketplace/brand/brandConfig";
import type { FineBinderyLocale } from "@/marketplace/i18n/fineBinderyLocale";
import { ACCESS_LINK_MESSAGES, type AccessMessageKey } from "@/marketplace/auth/accessLink";
import { MARELIURE_CONTACT_EMAIL } from "@/marketplace/legal/legalEntity";

export interface AccountCopy {
  tabsLabel: string;
  signinTab: string;
  signupTab: string;
  signinHeading: string;
  signinLead: string;
  signupHeading: string;
  signupLead: string;
  linkHeading: string;
  linkLead: string;
  customerHeading: string;
  forgotPassword: string;
  useLinkInstead: string;
  backToPassword: string;
  noAccountPrompt: string;
  noAccountAction: string;
  haveAccountPrompt: string;
  haveAccountAction: string;
  displayNameLabel: string;
  workshopNameLabel: string;
  cityLabel: string;
  optional: string;
  newPasswordLabel: string;
  passwordHint: string;
  showPassword: string;
  hidePassword: string;
  acceptPrefix: string;
  termsLabel: string;
  termsHref: string;
  and: string;
  privacyLabel: string;
  privacyHref: string;
  signupButton: (sending: boolean) => string;
  verifyHeading: string;
  verifyBody: (email: string) => string;
  verifyButton: (verifying: boolean) => string;
  continueButton: string;
  changeAddress: string;
  toCustomerPrompt: string;
  toCustomerAction: string;
  toBinderPrompt: string;
  toBinderAction: string;
  recoverHeading: string;
  recoverLead: string;
  newPasswordHeading: string;
  newPasswordBody: string;
  saveNewPasswordButton: (saving: boolean) => string;
  laterButton: string;
  /** Les refus du lien et du code (accessLink.ts), dans la langue de la page. */
  messages: Record<AccessMessageKey, string>;
  perksHeading: string;
  perks: string[];
  perksNote: string;
  customerAsideHeading: string;
  customerAsideBody: string;
}

const FR: AccountCopy = {
  tabsLabel: "Compte atelier",
  signinTab: "Se connecter",
  signupTab: "Créer mon compte",
  signinHeading: "Connexion à votre atelier",
  signinLead: "Retrouvez vos devis, vos clients, vos ouvrages et vos factures.",
  signupHeading: "Créer votre compte atelier",
  signupLead: "Quelques informations, une adresse vérifiée par code, et votre atelier est prêt.",
  linkHeading: "Connexion par e-mail",
  linkLead: "Recevez un lien et un code de connexion, sans mot de passe.",
  customerHeading: "Suivre mon projet",
  forgotPassword: "Mot de passe oublié ?",
  useLinkInstead: "Recevoir un lien de connexion par e-mail",
  backToPassword: "Se connecter avec un mot de passe",
  noAccountPrompt: "Pas encore de compte ?",
  noAccountAction: "Créer mon compte atelier",
  haveAccountPrompt: "Déjà un compte ?",
  haveAccountAction: "Se connecter",
  displayNameLabel: "Votre nom",
  workshopNameLabel: "Nom de votre atelier",
  cityLabel: "Ville",
  optional: "(facultatif)",
  newPasswordLabel: "Mot de passe",
  passwordHint: "8 caractères au moins.",
  showPassword: "Afficher",
  hidePassword: "Masquer",
  acceptPrefix: "J'accepte les",
  termsLabel: "conditions ateliers",
  termsHref: "/conditions-ateliers",
  and: "et la",
  privacyLabel: "politique de confidentialité",
  privacyHref: "/confidentialite",
  signupButton: (sending) => (sending ? "Création…" : "Créer mon compte"),
  verifyHeading: "Vérifiez votre adresse e-mail",
  verifyBody: (email) =>
    `Un code vient de partir vers ${email}. Saisissez-le ci-dessous pour activer votre compte. S'il n'arrive pas d'ici quelques minutes, regardez dans les courriers indésirables.`,
  verifyButton: (verifying) => (verifying ? "Vérification…" : "Activer mon compte"),
  continueButton: "Continuer vers mon atelier",
  changeAddress: "Modifier mon adresse",
  toCustomerPrompt: "Vous suivez un projet confié à un atelier ?",
  toCustomerAction: "Espace client",
  toBinderPrompt: "Vous êtes relieur ou restaurateur ?",
  toBinderAction: "Connexion atelier",
  recoverHeading: "Mot de passe oublié",
  recoverLead: "Indiquez votre adresse : vous recevez un code, puis vous choisissez un nouveau mot de passe.",
  newPasswordHeading: "Choisir un nouveau mot de passe",
  newPasswordBody: "Il remplace l'ancien dès maintenant.",
  saveNewPasswordButton: (saving) => (saving ? "Enregistrement…" : "Enregistrer mon mot de passe"),
  laterButton: "Plus tard",
  messages: ACCESS_LINK_MESSAGES,
  perksHeading: "Votre atelier en ligne",
  perks: [
    "Devis et factures à votre nom, prêts à envoyer",
    "Clients, ouvrages et suivi des travaux au même endroit",
    "Un lien de prise de projet à partager à vos clients",
  ],
  perksNote: "Essai gratuit de 14 jours sans carte bancaire, puis 19,90 € HT par mois, sans engagement.",
  customerAsideHeading: "Pas de compte à créer",
  customerAsideBody:
    "Votre espace client s'ouvre avec l'adresse e-mail donnée à votre atelier. Vous y retrouvez votre projet, ses photos et les documents de l'atelier.",
};

const FR_FINE_BINDERY: AccountCopy = {
  ...FR,
  privacyHref: "/privacy-policy",
  termsLabel: "conditions d'utilisation",
  termsHref: "/terms-of-use",
};

const EN: AccountCopy = {
  tabsLabel: "Workshop account",
  signinTab: "Sign in",
  signupTab: "Create an account",
  signinHeading: "Sign in to your workshop",
  signinLead: "Your quotes, clients, books and invoices, all in one place.",
  signupHeading: "Create your workshop account",
  signupLead: "A few details, an address verified by code, and your workshop is ready.",
  linkHeading: "Sign in by email",
  linkLead: "Receive a sign-in link and code, no password needed.",
  customerHeading: "Follow my project",
  forgotPassword: "Forgot your password?",
  useLinkInstead: "Email me a sign-in link instead",
  backToPassword: "Sign in with a password",
  noAccountPrompt: "No account yet?",
  noAccountAction: "Create a workshop account",
  haveAccountPrompt: "Already have an account?",
  haveAccountAction: "Sign in",
  displayNameLabel: "Your name",
  workshopNameLabel: "Workshop name",
  cityLabel: "City",
  optional: "(optional)",
  newPasswordLabel: "Password",
  passwordHint: "At least 8 characters.",
  showPassword: "Show",
  hidePassword: "Hide",
  acceptPrefix: "I accept the",
  termsLabel: "terms of use",
  termsHref: "/terms-of-use",
  and: "and the",
  privacyLabel: "privacy policy",
  privacyHref: "/privacy-policy",
  signupButton: (sending) => (sending ? "Creating…" : "Create my account"),
  verifyHeading: "Check your email",
  verifyBody: (email) =>
    `We've just sent a code to ${email}. Enter it below to activate your account. If it doesn't arrive within a few minutes, check your spam folder.`,
  verifyButton: (verifying) => (verifying ? "Verifying…" : "Activate my account"),
  continueButton: "Continue to my workshop",
  changeAddress: "Change my address",
  toCustomerPrompt: "Following a project entrusted to a workshop?",
  toCustomerAction: "Client space",
  toBinderPrompt: "Are you a bookbinder or conservator?",
  toBinderAction: "Workshop sign-in",
  recoverHeading: "Forgot your password",
  recoverLead: "Enter your address: you'll receive a code, then choose a new password.",
  newPasswordHeading: "Choose a new password",
  newPasswordBody: "It replaces the old one straight away.",
  saveNewPasswordButton: (saving) => (saving ? "Saving…" : "Save my password"),
  laterButton: "Later",
  messages: {
    invalid: "This email address doesn't look valid.",
    tooSoon: "A link was just sent to this address. Please wait a minute before asking for another.",
    unavailable: `Sending is temporarily unavailable. Please write to us at ${MARELIURE_CONTACT_EMAIL}.`,
    failed: "The email could not be sent. Please try again in a moment.",
    codeMissing: "Enter the code from the email.",
    codeInvalid: "This code isn't recognised or has expired. Check it or ask for a new one.",
    linkExpired: "This sign-in link has expired or was already used. Ask for a new one below.",
    linkFailed: "This sign-in link could not be used. Ask for a new one below.",
  },
  perksHeading: "Your workshop online",
  perks: [
    "Quotes and invoices in your name, ready to send",
    "Clients, books and work in progress in one place",
    "A project-intake link to share with your clients",
  ],
  perksNote: "Free 14-day trial, no card required, then €19.90 per month (excl. VAT), cancel anytime.",
  customerAsideHeading: "No account to create",
  customerAsideBody:
    "Your client space opens with the email address you gave the workshop. You'll find your project, its photos and the workshop's documents there.",
};

const DE: AccountCopy = {
  ...EN,
  tabsLabel: "Werkstattkonto",
  signinTab: "Anmelden",
  signupTab: "Konto erstellen",
  signinHeading: "Bei Ihrer Werkstatt anmelden",
  signinLead: "Ihre Angebote, Kundschaft, Bücher und Rechnungen an einem Ort.",
  signupHeading: "Werkstattkonto erstellen",
  signupLead: "Ein paar Angaben, eine per Code bestätigte Adresse – und Ihre Werkstatt ist bereit.",
  linkHeading: "Anmeldung per E-Mail",
  linkLead: "Sie erhalten einen Anmeldelink und einen Code, ganz ohne Passwort.",
  customerHeading: "Mein Projekt verfolgen",
  forgotPassword: "Passwort vergessen?",
  useLinkInstead: "Stattdessen einen Anmeldelink per E-Mail erhalten",
  backToPassword: "Mit Passwort anmelden",
  noAccountPrompt: "Noch kein Konto?",
  noAccountAction: "Werkstattkonto erstellen",
  haveAccountPrompt: "Bereits ein Konto?",
  haveAccountAction: "Anmelden",
  displayNameLabel: "Ihr Name",
  workshopNameLabel: "Name der Werkstatt",
  cityLabel: "Stadt",
  optional: "(optional)",
  newPasswordLabel: "Passwort",
  passwordHint: "Mindestens 8 Zeichen.",
  showPassword: "Anzeigen",
  hidePassword: "Verbergen",
  acceptPrefix: "Ich akzeptiere die",
  termsLabel: "Nutzungsbedingungen",
  and: "und die",
  privacyLabel: "Datenschutzerklärung",
  signupButton: (sending) => (sending ? "Wird erstellt…" : "Konto erstellen"),
  verifyHeading: "Bestätigen Sie Ihre E-Mail-Adresse",
  verifyBody: (email) =>
    `Wir haben soeben einen Code an ${email} gesendet. Geben Sie ihn unten ein, um Ihr Konto zu aktivieren. Prüfen Sie auch den Spam-Ordner.`,
  verifyButton: (verifying) => (verifying ? "Wird geprüft…" : "Konto aktivieren"),
  continueButton: "Weiter zu meiner Werkstatt",
  changeAddress: "Adresse ändern",
  toCustomerPrompt: "Sie verfolgen ein Projekt bei einer Werkstatt?",
  toCustomerAction: "Kundenbereich",
  toBinderPrompt: "Sie sind Buchbinder oder Restaurator?",
  toBinderAction: "Werkstatt-Anmeldung",
  recoverHeading: "Passwort vergessen",
  recoverLead: "Geben Sie Ihre Adresse ein: Sie erhalten einen Code und wählen dann ein neues Passwort.",
  newPasswordHeading: "Neues Passwort wählen",
  newPasswordBody: "Es ersetzt das alte ab sofort.",
  saveNewPasswordButton: (saving) => (saving ? "Wird gespeichert…" : "Passwort speichern"),
  laterButton: "Später",
  messages: {
    invalid: "Diese E-Mail-Adresse scheint ungültig zu sein.",
    tooSoon: "An diese Adresse wurde gerade ein Link gesendet. Bitte warten Sie eine Minute.",
    unavailable: `Der Versand ist vorübergehend nicht möglich. Schreiben Sie uns an ${MARELIURE_CONTACT_EMAIL}.`,
    failed: "Die E-Mail konnte nicht gesendet werden. Bitte versuchen Sie es gleich noch einmal.",
    codeMissing: "Geben Sie den Code aus der E-Mail ein.",
    codeInvalid: "Dieser Code wird nicht erkannt oder ist abgelaufen. Prüfen Sie ihn oder fordern Sie einen neuen an.",
    linkExpired: "Dieser Anmeldelink ist abgelaufen oder wurde bereits verwendet. Fordern Sie unten einen neuen an.",
    linkFailed: "Dieser Anmeldelink konnte nicht verwendet werden. Fordern Sie unten einen neuen an.",
  },
  perksHeading: "Ihre Werkstatt online",
  perks: [
    "Angebote und Rechnungen in Ihrem Namen, versandbereit",
    "Kundschaft, Bücher und laufende Arbeiten an einem Ort",
    "Ein Projektlink, den Sie mit Ihrer Kundschaft teilen",
  ],
  perksNote: "14 Tage kostenlos testen, ohne Karte, danach 19,90 € netto pro Monat, jederzeit kündbar.",
  customerAsideHeading: "Kein Konto nötig",
  customerAsideBody:
    "Ihr Kundenbereich öffnet sich mit der E-Mail-Adresse, die Sie der Werkstatt gegeben haben. Dort finden Sie Ihr Projekt, die Fotos und die Dokumente der Werkstatt.",
};

const IT: AccountCopy = {
  ...EN,
  tabsLabel: "Account del laboratorio",
  signinTab: "Accedi",
  signupTab: "Crea un account",
  signinHeading: "Accedi al tuo laboratorio",
  signinLead: "Preventivi, clienti, libri e fatture in un unico posto.",
  signupHeading: "Crea l'account del laboratorio",
  signupLead: "Qualche dato, un indirizzo verificato con un codice, e il tuo laboratorio è pronto.",
  linkHeading: "Accesso via e-mail",
  linkLead: "Ricevi un link e un codice di accesso, senza password.",
  customerHeading: "Seguire il mio progetto",
  forgotPassword: "Password dimenticata?",
  useLinkInstead: "Ricevi invece un link di accesso via e-mail",
  backToPassword: "Accedi con la password",
  noAccountPrompt: "Non hai ancora un account?",
  noAccountAction: "Crea l'account del laboratorio",
  haveAccountPrompt: "Hai già un account?",
  haveAccountAction: "Accedi",
  displayNameLabel: "Il tuo nome",
  workshopNameLabel: "Nome del laboratorio",
  cityLabel: "Città",
  optional: "(facoltativo)",
  newPasswordLabel: "Password",
  passwordHint: "Almeno 8 caratteri.",
  showPassword: "Mostra",
  hidePassword: "Nascondi",
  acceptPrefix: "Accetto le",
  termsLabel: "condizioni d'uso",
  and: "e la",
  privacyLabel: "politica sulla privacy",
  signupButton: (sending) => (sending ? "Creazione…" : "Crea il mio account"),
  verifyHeading: "Verifica il tuo indirizzo e-mail",
  verifyBody: (email) =>
    `Abbiamo appena inviato un codice a ${email}. Inseriscilo qui sotto per attivare l'account. Controlla anche la cartella spam.`,
  verifyButton: (verifying) => (verifying ? "Verifica…" : "Attiva il mio account"),
  continueButton: "Vai al mio laboratorio",
  changeAddress: "Modifica il mio indirizzo",
  toCustomerPrompt: "Segui un progetto affidato a un laboratorio?",
  toCustomerAction: "Area clienti",
  toBinderPrompt: "Sei rilegatore o restauratore?",
  toBinderAction: "Accesso laboratorio",
  recoverHeading: "Password dimenticata",
  recoverLead: "Inserisci il tuo indirizzo: riceverai un codice, poi sceglierai una nuova password.",
  newPasswordHeading: "Scegli una nuova password",
  newPasswordBody: "Sostituisce subito quella precedente.",
  saveNewPasswordButton: (saving) => (saving ? "Salvataggio…" : "Salva la password"),
  laterButton: "Più tardi",
  messages: {
    invalid: "Questo indirizzo e-mail non sembra valido.",
    tooSoon: "Abbiamo appena inviato un link a questo indirizzo. Attendi un minuto prima di richiederne un altro.",
    unavailable: `L'invio è momentaneamente non disponibile. Scrivici a ${MARELIURE_CONTACT_EMAIL}.`,
    failed: "Impossibile inviare l'e-mail. Riprova tra poco.",
    codeMissing: "Inserisci il codice ricevuto via e-mail.",
    codeInvalid: "Codice non riconosciuto o scaduto. Controllalo o richiedine uno nuovo.",
    linkExpired: "Questo link di accesso è scaduto o è già stato usato. Richiedine uno nuovo qui sotto.",
    linkFailed: "Questo link di accesso non può essere usato. Richiedine uno nuovo qui sotto.",
  },
  perksHeading: "Il tuo laboratorio online",
  perks: [
    "Preventivi e fatture a tuo nome, pronti da inviare",
    "Clienti, libri e lavori in corso in un unico posto",
    "Un link per raccogliere le richieste dei tuoi clienti",
  ],
  perksNote: "Prova gratuita di 14 giorni senza carta, poi 19,90 € IVA esclusa al mese, senza vincoli.",
  customerAsideHeading: "Nessun account da creare",
  customerAsideBody:
    "La tua area clienti si apre con l'indirizzo e-mail dato al laboratorio. Lì trovi il progetto, le foto e i documenti del laboratorio.",
};

const ES: AccountCopy = {
  ...EN,
  tabsLabel: "Cuenta del taller",
  signinTab: "Acceder",
  signupTab: "Crear una cuenta",
  signinHeading: "Accede a tu taller",
  signinLead: "Tus presupuestos, clientes, libros y facturas en un solo lugar.",
  signupHeading: "Crea la cuenta de tu taller",
  signupLead: "Unos pocos datos, una dirección verificada con un código, y tu taller está listo.",
  linkHeading: "Acceso por correo",
  linkLead: "Recibe un enlace y un código de acceso, sin contraseña.",
  customerHeading: "Seguir mi proyecto",
  forgotPassword: "¿Olvidaste la contraseña?",
  useLinkInstead: "Recibir un enlace de acceso por correo",
  backToPassword: "Acceder con contraseña",
  noAccountPrompt: "¿Aún no tienes cuenta?",
  noAccountAction: "Crear la cuenta del taller",
  haveAccountPrompt: "¿Ya tienes cuenta?",
  haveAccountAction: "Acceder",
  displayNameLabel: "Tu nombre",
  workshopNameLabel: "Nombre del taller",
  cityLabel: "Ciudad",
  optional: "(opcional)",
  newPasswordLabel: "Contraseña",
  passwordHint: "Al menos 8 caracteres.",
  showPassword: "Mostrar",
  hidePassword: "Ocultar",
  acceptPrefix: "Acepto las",
  termsLabel: "condiciones de uso",
  and: "y la",
  privacyLabel: "política de privacidad",
  signupButton: (sending) => (sending ? "Creando…" : "Crear mi cuenta"),
  verifyHeading: "Verifica tu correo",
  verifyBody: (email) =>
    `Acabamos de enviar un código a ${email}. Introdúcelo abajo para activar tu cuenta. Revisa también la carpeta de spam.`,
  verifyButton: (verifying) => (verifying ? "Verificando…" : "Activar mi cuenta"),
  continueButton: "Continuar a mi taller",
  changeAddress: "Cambiar mi dirección",
  toCustomerPrompt: "¿Sigues un proyecto confiado a un taller?",
  toCustomerAction: "Espacio de cliente",
  toBinderPrompt: "¿Eres encuadernador o restaurador?",
  toBinderAction: "Acceso de taller",
  recoverHeading: "Contraseña olvidada",
  recoverLead: "Introduce tu dirección: recibirás un código y después elegirás una nueva contraseña.",
  newPasswordHeading: "Elige una nueva contraseña",
  newPasswordBody: "Sustituye a la anterior desde ahora.",
  saveNewPasswordButton: (saving) => (saving ? "Guardando…" : "Guardar mi contraseña"),
  laterButton: "Más tarde",
  messages: {
    invalid: "Esta dirección de correo no parece válida.",
    tooSoon: "Acabamos de enviar un enlace a esta dirección. Espera un minuto antes de pedir otro.",
    unavailable: `El envío no está disponible por el momento. Escríbenos a ${MARELIURE_CONTACT_EMAIL}.`,
    failed: "No se pudo enviar el correo. Inténtalo de nuevo en un momento.",
    codeMissing: "Introduce el código recibido por correo.",
    codeInvalid: "Este código no se reconoce o ha caducado. Compruébalo o pide uno nuevo.",
    linkExpired: "Este enlace de acceso ha caducado o ya se ha usado. Pide uno nuevo abajo.",
    linkFailed: "Este enlace de acceso no se pudo usar. Pide uno nuevo abajo.",
  },
  perksHeading: "Tu taller en línea",
  perks: [
    "Presupuestos y facturas a tu nombre, listos para enviar",
    "Clientes, libros y trabajos en curso en un solo lugar",
    "Un enlace de recepción de proyectos para tus clientes",
  ],
  perksNote: "Prueba gratuita de 14 días sin tarjeta, después 19,90 € sin IVA al mes, sin permanencia.",
  customerAsideHeading: "Sin cuenta que crear",
  customerAsideBody:
    "Tu espacio de cliente se abre con el correo que diste al taller. Allí encontrarás tu proyecto, sus fotos y los documentos del taller.",
};

const FINE_BINDERY_ACCOUNT_COPY: Record<FineBinderyLocale, AccountCopy> = {
  en: EN,
  fr: FR_FINE_BINDERY,
  de: DE,
  it: IT,
  es: ES,
};

export function accountCopy(brand: MarketplaceBrand, locale: FineBinderyLocale = "en"): AccountCopy {
  return brand === "FINE_BINDERY" ? FINE_BINDERY_ACCOUNT_COPY[locale] : FR;
}
