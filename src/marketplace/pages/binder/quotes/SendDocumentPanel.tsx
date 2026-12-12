/**
 * « Envoyer au client » : un devis ou une facture émise part par e-mail, PDF joint,
 * sans que l'atelier ait à le télécharger puis à ouvrir sa messagerie.
 */
import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { sendMyDocumentByEmail } from "@/marketplace/services/binderQuotes.data.functions";
import { hasWorkshopText, useWorkshopText } from "@/marketplace/i18n/workshopText";
import { parseServerError } from "@/marketplace/quotes/quoteFormat";
import { CARD, ErrorNote, FIELD, Field, PRIMARY_BUTTON } from "./quoteUi";

export function SendDocumentPanel({
  kind,
  id,
  clientEmail,
  reminder = false,
  onSent,
}: {
  kind: "quote" | "invoice";
  id: string;
  clientEmail: string | null;
  /** Le document se prête à une relance (sans réponse ou échu). */
  reminder?: boolean;
  onSent: () => unknown;
}) {
  const t = useWorkshopText();
  const send = useServerFn(sendMyDocumentByEmail);
  const [to, setTo] = useState(clientEmail ?? "");
  const [message, setMessage] = useState("");
  const [asReminder, setAsReminder] = useState(true);
  const isReminder = reminder && asReminder;
  const mutation = useMutation({
    mutationFn: () =>
      send({ data: { kind, id, to: to.trim(), message: message.trim(), locale: t.locale, ...(isReminder ? { reminder: true } : {}) } }),
    onSuccess: () => onSent(),
  });
  const failure = mutation.error ? parseServerError(mutation.error) : null;
  const fieldId = `send-${kind}-${id}`;

  return (
    <section aria-labelledby={`${fieldId}-title`} className={CARD}>
      <h2 id={`${fieldId}-title`} className="font-serif text-lg">
        {reminder ? t("Relancer le client") : t("Envoyer au client")}
      </h2>
      {reminder && (
        <p className="mt-1 text-sm font-medium">
          {kind === "quote"
            ? t("Ce devis a plus d'une semaine et attend toujours une réponse.")
            : t("L'échéance de cette facture est passée.")}
        </p>
      )}
      <p className="mt-1 text-sm text-muted-foreground">
        {kind === "quote"
          ? t("Le devis part en PDF. La réponse de votre client arrive sur l'e-mail de votre atelier.")
          : t("La facture part en PDF. La réponse de votre client arrive sur l'e-mail de votre atelier.")}
      </p>
      <form
        className="mt-3 space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          mutation.mutate();
        }}
      >
        <Field label={t("E-mail du client")} htmlFor={`${fieldId}-to`}>
          <input
            id={`${fieldId}-to`}
            type="email"
            required
            maxLength={254}
            className={FIELD}
            value={to}
            onChange={(event) => {
              setTo(event.target.value);
              mutation.reset();
            }}
          />
        </Field>
        <Field label={t("Votre message (facultatif)")} htmlFor={`${fieldId}-message`}>
          <textarea
            id={`${fieldId}-message`}
            rows={3}
            maxLength={1000}
            className={FIELD}
            value={message}
            onChange={(event) => {
              setMessage(event.target.value);
              mutation.reset();
            }}
          />
        </Field>
        {reminder && (
          <label className="flex min-h-11 items-center gap-3 text-sm">
            <input
              type="checkbox"
              checked={asReminder}
              onChange={(event) => {
                setAsReminder(event.target.checked);
                mutation.reset();
              }}
            />
            {t("Rédiger l'e-mail comme une relance")}
          </label>
        )}
        <button type="submit" className={PRIMARY_BUTTON} disabled={mutation.isPending || mutation.isSuccess}>
          {mutation.isPending ? t("Envoi…") : isReminder ? t("Envoyer la relance") : kind === "quote" ? t("Envoyer le devis") : t("Envoyer la facture")}
        </button>
      </form>
      {mutation.isSuccess && (
        <p role="status" className="mt-3 text-sm font-medium">
          {t("Envoyé à {email}.", { email: mutation.data.sentTo })}
        </p>
      )}
      {failure?.code === "profile_incomplete" ? (
        <p role="alert" className="mt-3 text-sm">
          {t("Ajoutez l'e-mail de votre atelier pour que vos clients puissent vous répondre :")}{" "}
          <Link to="/atelier/tarifs" className="underline">
            {t("Compléter mon profil")}
          </Link>
        </p>
      ) : (
        failure && (
          <ErrorNote>
            {mutation.error instanceof Error && hasWorkshopText(mutation.error.message)
              ? t(mutation.error.message)
              : t("L'e-mail n'est pas parti. Vérifiez l'adresse du client puis réessayez.")}
          </ErrorNote>
        )
      )}
    </section>
  );
}
