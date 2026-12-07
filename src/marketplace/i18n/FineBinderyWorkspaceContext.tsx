import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  FINE_BINDERY_LOCALE_STORAGE_KEY,
  resolveFineBinderyLocale,
  type FineBinderyLocale,
} from "./fineBinderyLocale";

type FineBinderyWorkspace = {
  isFineBindery: boolean;
  locale: FineBinderyLocale;
  setLocale: (locale: FineBinderyLocale) => void;
};

const Context = createContext<FineBinderyWorkspace>({
  isFineBindery: false,
  locale: "fr",
  setLocale: () => undefined,
});

export const PROFESSIONAL_COPY = {
  en: {
    today: "Today",
    projects: "Projects",
    messages: "Messages",
    quotes: "Quotes",
    books: "Books",
    contacts: "Contacts",
    invoices: "Invoices",
    settings: "Settings",
    subscription: "Subscription and payments",
    profile: "Public profile",
    work: "To handle",
    workshop: "My workshop",
    space: "Workshop space",
    signOut: "Sign out",
    signedIn: "Signed in as",
    more: "More",
    language: "Language",
    skipToContent: "Skip to content",
    suspendedNotice: "Your workshop is suspended: your quotes, invoices, books and contacts remain available to view, but nothing can be created or changed. You can still invoice work already done, issue credit notes, return the books in your care and record payments received.",
    workspaceNavigation: "Workshop navigation",
    mobileNavigation: "Mobile navigation",
  },
  fr: {
    today: "Aujourd’hui",
    projects: "Projets",
    messages: "Messages",
    quotes: "Devis",
    books: "Ouvrages",
    contacts: "Contacts",
    invoices: "Factures",
    settings: "Paramètres",
    subscription: "Abonnement et paiements",
    profile: "Profil public",
    work: "À traiter",
    workshop: "Mon atelier",
    space: "Espace atelier",
    signOut: "Se déconnecter",
    signedIn: "Connecté en tant que",
    more: "Plus",
    language: "Langue",
    skipToContent: "Aller au contenu",
    suspendedNotice: "Votre atelier est suspendu : vos devis, factures, ouvrages et contacts restent consultables, mais plus rien ne peut être créé ni modifié. Vous pouvez encore facturer un travail réalisé, émettre un avoir, renvoyer les livres confiés et enregistrer un paiement reçu.",
    workspaceNavigation: "Navigation de l’atelier",
    mobileNavigation: "Navigation mobile",
  },
  de: {
    today: "Heute",
    projects: "Projekte",
    messages: "Nachrichten",
    quotes: "Angebote",
    books: "Bücher",
    contacts: "Kontakte",
    invoices: "Rechnungen",
    settings: "Einstellungen",
    subscription: "Abonnement und Zahlungen",
    profile: "Öffentliches Profil",
    work: "Zu bearbeiten",
    workshop: "Meine Werkstatt",
    space: "Werkstattbereich",
    signOut: "Abmelden",
    signedIn: "Angemeldet als",
    more: "Mehr",
    language: "Sprache",
    skipToContent: "Zum Inhalt springen",
    suspendedNotice: "Ihre Werkstatt ist gesperrt: Angebote, Rechnungen, Werke und Kontakte bleiben einsehbar, es kann aber nichts mehr angelegt oder geändert werden. Die Abrechnung bereits ausgeführter Arbeiten, Gutschriften, die Rücksendung anvertrauter Bücher und die Erfassung erhaltener Zahlungen bleiben möglich.",
    workspaceNavigation: "Werkstattnavigation",
    mobileNavigation: "Mobile Navigation",
  },
  it: {
    today: "Oggi",
    projects: "Progetti",
    messages: "Messaggi",
    quotes: "Preventivi",
    books: "Libri",
    contacts: "Contatti",
    invoices: "Fatture",
    settings: "Impostazioni",
    subscription: "Abbonamento e pagamenti",
    profile: "Profilo pubblico",
    work: "Da gestire",
    workshop: "Il mio laboratorio",
    space: "Area laboratorio",
    signOut: "Esci",
    signedIn: "Accesso come",
    more: "Altro",
    language: "Lingua",
    skipToContent: "Vai al contenuto",
    suspendedNotice: "Il tuo laboratorio è sospeso: preventivi, fatture, opere e contatti restano consultabili, ma non si può più creare né modificare nulla. Puoi ancora fatturare un lavoro già svolto, emettere note di credito, restituire i libri affidati e registrare i pagamenti ricevuti.",
    workspaceNavigation: "Navigazione del laboratorio",
    mobileNavigation: "Navigazione mobile",
  },
  es: {
    today: "Hoy",
    projects: "Proyectos",
    messages: "Mensajes",
    quotes: "Presupuestos",
    books: "Libros",
    contacts: "Contactos",
    invoices: "Facturas",
    settings: "Ajustes",
    subscription: "Suscripción y pagos",
    profile: "Perfil público",
    work: "Por atender",
    workshop: "Mi taller",
    space: "Espacio del taller",
    signOut: "Cerrar sesión",
    signedIn: "Sesión iniciada como",
    more: "Más",
    language: "Idioma",
    skipToContent: "Ir al contenido",
    suspendedNotice: "Tu taller está suspendido: tus presupuestos, facturas, obras y contactos siguen disponibles para consulta, pero ya no se puede crear ni modificar nada. Aún puedes facturar un trabajo ya realizado, emitir facturas rectificativas, devolver los libros confiados y registrar los pagos recibidos.",
    workspaceNavigation: "Navegación del taller",
    mobileNavigation: "Navegación móvil",
  },
} as const;

export function FineBinderyWorkspaceProvider({ children }: { children: ReactNode }) {
  const [value, setValue] = useState({ isFineBindery: false, locale: "fr" as FineBinderyLocale });
  useEffect(() => {
    const isFineBindery =
      window.location.hostname === "finebindery.com" ||
      window.location.hostname.endsWith(".finebindery.com") ||
      window.localStorage.getItem("marketplace-brand") === "FINE_BINDERY";
    const locale = isFineBindery
      ? resolveFineBinderyLocale(window.localStorage.getItem(FINE_BINDERY_LOCALE_STORAGE_KEY))
      : "fr";
    setValue({ isFineBindery, locale });
    document.documentElement.lang = locale;
  }, []);
  const setLocale = useCallback(
    (locale: FineBinderyLocale) => {
      setValue((current) => (current.isFineBindery ? { ...current, locale } : current));
      if (value.isFineBindery) {
        window.localStorage.setItem(FINE_BINDERY_LOCALE_STORAGE_KEY, locale);
        document.documentElement.lang = locale;
      }
    },
    [value.isFineBindery],
  );
  return (
    <Context.Provider value={useMemo(() => ({ ...value, setLocale }), [setLocale, value])}>
      {children}
    </Context.Provider>
  );
}

export function useFineBinderyWorkspace() {
  return useContext(Context);
}
