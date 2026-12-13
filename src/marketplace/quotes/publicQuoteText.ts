/**
 * Les mots de la page où le client répond à un devis. Le client n'a pas de compte et ne lit pas
 * l'espace atelier : la langue vient de l'e-mail qu'il a reçu (`?l=`), pas de l'interface de l'atelier.
 */
export const PUBLIC_QUOTE_LOCALES = ["fr", "en", "de", "it", "es"] as const;
export type PublicQuoteLocale = (typeof PUBLIC_QUOTE_LOCALES)[number];

export function publicQuoteLocale(value: unknown): PublicQuoteLocale {
  return (PUBLIC_QUOTE_LOCALES as readonly string[]).includes(String(value)) ? (value as PublicQuoteLocale) : "fr";
}

export const INTL_LOCALE: Record<PublicQuoteLocale, string> = { fr: "fr-FR", en: "en-GB", de: "de-DE", it: "it-IT", es: "es-ES" };

export interface PublicQuoteCopy {
  title: (workshop: string, number: string) => string;
  loading: string;
  unavailable: string;
  for: (client: string) => string;
  validUntil: (date: string) => string;
  item: { quantity: string; total: string };
  totals: { ht: string; vat: string; ttc: string; discount: string; deposit: string };
  pdf: string;
  pdfFailed: string;
  nameLabel: string;
  nameHelp: string;
  consent: (number: string, total: string) => string;
  accept: string;
  refuse: string;
  confirmRefuse: string;
  cancel: string;
  sending: string;
  state: {
    accepted: (name: string, date: string) => string;
    refused: (name: string, date: string) => string;
    expired: string;
    withdrawn: string;
  };
  errors: { quote_closed: string; quote_expired: string; agreement_required: string; link_unavailable: string; failed: string };
}

export const PUBLIC_QUOTE_COPY: Record<PublicQuoteLocale, PublicQuoteCopy> = {
  fr: {
    title: (w, n) => `Devis ${n} — ${w}`,
    loading: "Chargement du devis…",
    unavailable: "Ce lien est indisponible ou a expiré. Contactez votre atelier.",
    for: (c) => `Devis établi pour ${c}`,
    validUntil: (d) => `Valable jusqu'au ${d}`,
    item: { quantity: "Quantité", total: "Total HT" },
    totals: { ht: "Total HT", vat: "TVA", ttc: "Total TTC", discount: "Remise", deposit: "Acompte demandé" },
    pdf: "Télécharger le devis en PDF",
    pdfFailed: "Le PDF n'a pas pu être préparé. Réessayez ou contactez votre atelier.",
    nameLabel: "Votre nom et prénom",
    nameHelp: "Votre nom vaut signature : il est conservé avec la date de votre réponse.",
    consent: (n, t) => `En acceptant, je confirme mon accord pour le devis ${n}, d'un montant de ${t} TTC.`,
    accept: "J'accepte ce devis",
    refuse: "Je refuse ce devis",
    confirmRefuse: "Confirmer le refus",
    cancel: "Annuler",
    sending: "Envoi de votre réponse…",
    state: {
      accepted: (n, d) => `Devis accepté par ${n} le ${d}. L'atelier a été prévenu.`,
      refused: (n, d) => `Devis refusé par ${n} le ${d}. L'atelier a été prévenu.`,
      expired: "Ce devis n'est plus valable. Contactez votre atelier si vous souhaitez le reprendre.",
      withdrawn: "Ce devis n'est plus ouvert à réponse. Contactez votre atelier.",
    },
    errors: {
      quote_closed: "Ce devis a déjà reçu une réponse ou n'est plus ouvert. Rechargez la page.",
      quote_expired: "Ce devis n'est plus valable. Contactez votre atelier.",
      agreement_required: "Ce devis demande un accord particulier : répondez directement à votre atelier.",
      link_unavailable: "Ce lien est indisponible ou a expiré. Contactez votre atelier.",
      failed: "Votre réponse n'a pas pu être enregistrée. Réessayez ou contactez votre atelier.",
    },
  },
  en: {
    title: (w, n) => `Quote ${n} — ${w}`,
    loading: "Loading the quote…",
    unavailable: "This link is unavailable or has expired. Please contact your workshop.",
    for: (c) => `Quote prepared for ${c}`,
    validUntil: (d) => `Valid until ${d}`,
    item: { quantity: "Quantity", total: "Total excl. VAT" },
    totals: { ht: "Total excl. VAT", vat: "VAT", ttc: "Total incl. VAT", discount: "Discount", deposit: "Deposit requested" },
    pdf: "Download the quote as PDF",
    pdfFailed: "The PDF could not be prepared. Try again or contact your workshop.",
    nameLabel: "Your full name",
    nameHelp: "Your name acts as your signature: it is kept with the date of your answer.",
    consent: (n, t) => `By accepting, I confirm my agreement to quote ${n}, for ${t} including VAT.`,
    accept: "I accept this quote",
    refuse: "I decline this quote",
    confirmRefuse: "Confirm the refusal",
    cancel: "Cancel",
    sending: "Sending your answer…",
    state: {
      accepted: (n, d) => `Quote accepted by ${n} on ${d}. The workshop has been notified.`,
      refused: (n, d) => `Quote declined by ${n} on ${d}. The workshop has been notified.`,
      expired: "This quote is no longer valid. Contact your workshop if you would like to revive it.",
      withdrawn: "This quote is no longer open for a reply. Please contact your workshop.",
    },
    errors: {
      quote_closed: "This quote has already been answered or is no longer open. Reload the page.",
      quote_expired: "This quote is no longer valid. Please contact your workshop.",
      agreement_required: "This quote needs a specific agreement: please reply directly to your workshop.",
      link_unavailable: "This link is unavailable or has expired. Please contact your workshop.",
      failed: "Your answer could not be saved. Try again or contact your workshop.",
    },
  },
  de: {
    title: (w, n) => `Angebot ${n} — ${w}`,
    loading: "Angebot wird geladen…",
    unavailable: "Dieser Link ist nicht verfügbar oder abgelaufen. Bitte wenden Sie sich an Ihre Werkstatt.",
    for: (c) => `Angebot für ${c}`,
    validUntil: (d) => `Gültig bis ${d}`,
    item: { quantity: "Menge", total: "Netto" },
    totals: { ht: "Netto", vat: "MwSt.", ttc: "Brutto", discount: "Rabatt", deposit: "Angeforderte Anzahlung" },
    pdf: "Angebot als PDF herunterladen",
    pdfFailed: "Das PDF konnte nicht erstellt werden. Versuchen Sie es erneut oder kontaktieren Sie Ihre Werkstatt.",
    nameLabel: "Ihr vollständiger Name",
    nameHelp: "Ihr Name gilt als Unterschrift: Er wird mit dem Datum Ihrer Antwort gespeichert.",
    consent: (n, t) => `Mit der Annahme bestätige ich mein Einverständnis zum Angebot ${n} über ${t} inkl. MwSt.`,
    accept: "Ich nehme dieses Angebot an",
    refuse: "Ich lehne dieses Angebot ab",
    confirmRefuse: "Ablehnung bestätigen",
    cancel: "Abbrechen",
    sending: "Ihre Antwort wird gesendet…",
    state: {
      accepted: (n, d) => `Angebot von ${n} am ${d} angenommen. Die Werkstatt wurde benachrichtigt.`,
      refused: (n, d) => `Angebot von ${n} am ${d} abgelehnt. Die Werkstatt wurde benachrichtigt.`,
      expired: "Dieses Angebot ist nicht mehr gültig. Wenden Sie sich an Ihre Werkstatt, wenn Sie es erneuern möchten.",
      withdrawn: "Dieses Angebot kann nicht mehr beantwortet werden. Bitte wenden Sie sich an Ihre Werkstatt.",
    },
    errors: {
      quote_closed: "Dieses Angebot wurde bereits beantwortet oder ist nicht mehr offen. Laden Sie die Seite neu.",
      quote_expired: "Dieses Angebot ist nicht mehr gültig. Bitte wenden Sie sich an Ihre Werkstatt.",
      agreement_required: "Dieses Angebot erfordert eine besondere Vereinbarung: Antworten Sie bitte direkt Ihrer Werkstatt.",
      link_unavailable: "Dieser Link ist nicht verfügbar oder abgelaufen. Bitte wenden Sie sich an Ihre Werkstatt.",
      failed: "Ihre Antwort konnte nicht gespeichert werden. Versuchen Sie es erneut oder kontaktieren Sie Ihre Werkstatt.",
    },
  },
  it: {
    title: (w, n) => `Preventivo ${n} — ${w}`,
    loading: "Caricamento del preventivo…",
    unavailable: "Questo link non è disponibile o è scaduto. Contattate il vostro laboratorio.",
    for: (c) => `Preventivo redatto per ${c}`,
    validUntil: (d) => `Valido fino al ${d}`,
    item: { quantity: "Quantità", total: "Totale IVA esclusa" },
    totals: { ht: "Totale IVA esclusa", vat: "IVA", ttc: "Totale IVA inclusa", discount: "Sconto", deposit: "Acconto richiesto" },
    pdf: "Scarica il preventivo in PDF",
    pdfFailed: "Non è stato possibile preparare il PDF. Riprovate o contattate il vostro laboratorio.",
    nameLabel: "Nome e cognome",
    nameHelp: "Il vostro nome vale come firma: viene conservato con la data della risposta.",
    consent: (n, t) => `Accettando, confermo il mio accordo per il preventivo ${n}, di ${t} IVA inclusa.`,
    accept: "Accetto questo preventivo",
    refuse: "Rifiuto questo preventivo",
    confirmRefuse: "Conferma il rifiuto",
    cancel: "Annulla",
    sending: "Invio della risposta…",
    state: {
      accepted: (n, d) => `Preventivo accettato da ${n} il ${d}. Il laboratorio è stato avvisato.`,
      refused: (n, d) => `Preventivo rifiutato da ${n} il ${d}. Il laboratorio è stato avvisato.`,
      expired: "Questo preventivo non è più valido. Contattate il vostro laboratorio se desiderate riprenderlo.",
      withdrawn: "Questo preventivo non è più aperto a una risposta. Contattate il vostro laboratorio.",
    },
    errors: {
      quote_closed: "Questo preventivo ha già ricevuto una risposta o non è più aperto. Ricaricate la pagina.",
      quote_expired: "Questo preventivo non è più valido. Contattate il vostro laboratorio.",
      agreement_required: "Questo preventivo richiede un accordo particolare: rispondete direttamente al vostro laboratorio.",
      link_unavailable: "Questo link non è disponibile o è scaduto. Contattate il vostro laboratorio.",
      failed: "Non è stato possibile registrare la risposta. Riprovate o contattate il vostro laboratorio.",
    },
  },
  es: {
    title: (w, n) => `Presupuesto ${n} — ${w}`,
    loading: "Cargando el presupuesto…",
    unavailable: "Este enlace no está disponible o ha caducado. Póngase en contacto con su taller.",
    for: (c) => `Presupuesto preparado para ${c}`,
    validUntil: (d) => `Válido hasta el ${d}`,
    item: { quantity: "Cantidad", total: "Total sin IVA" },
    totals: { ht: "Total sin IVA", vat: "IVA", ttc: "Total con IVA", discount: "Descuento", deposit: "Anticipo solicitado" },
    pdf: "Descargar el presupuesto en PDF",
    pdfFailed: "No se pudo preparar el PDF. Inténtelo de nuevo o contacte con su taller.",
    nameLabel: "Su nombre y apellidos",
    nameHelp: "Su nombre vale como firma: se conserva con la fecha de su respuesta.",
    consent: (n, t) => `Al aceptar, confirmo mi conformidad con el presupuesto ${n}, por ${t} con IVA.`,
    accept: "Acepto este presupuesto",
    refuse: "Rechazo este presupuesto",
    confirmRefuse: "Confirmar el rechazo",
    cancel: "Cancelar",
    sending: "Enviando su respuesta…",
    state: {
      accepted: (n, d) => `Presupuesto aceptado por ${n} el ${d}. Se ha avisado al taller.`,
      refused: (n, d) => `Presupuesto rechazado por ${n} el ${d}. Se ha avisado al taller.`,
      expired: "Este presupuesto ya no es válido. Contacte con su taller si desea retomarlo.",
      withdrawn: "Este presupuesto ya no admite respuesta. Póngase en contacto con su taller.",
    },
    errors: {
      quote_closed: "Este presupuesto ya ha recibido una respuesta o ya no está abierto. Recargue la página.",
      quote_expired: "Este presupuesto ya no es válido. Póngase en contacto con su taller.",
      agreement_required: "Este presupuesto requiere un acuerdo particular: responda directamente a su taller.",
      link_unavailable: "Este enlace no está disponible o ha caducado. Póngase en contacto con su taller.",
      failed: "No se pudo guardar su respuesta. Inténtelo de nuevo o contacte con su taller.",
    },
  },
};
