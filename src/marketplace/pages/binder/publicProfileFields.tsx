import { useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  deleteMyFineBinderyPortfolioItem,
  getMyFineBinderyProfile,
  saveMyFineBinderyPortfolioItem,
  uploadMyFineBinderyPortfolioPhoto,
} from "@/marketplace/services/fineBinderyProfile.data.functions";
import { PUBLIC_MATERIALS, PUBLIC_TECHNIQUES } from "@/marketplace/binders/fineBinderyProfile";
import { CARD, ErrorNote, FIELD, Field, PRIMARY_BUTTON } from "./quotes/quoteUi";
import { useFineBinderyWorkspace } from "@/marketplace/i18n/FineBinderyWorkspaceContext";
import { techniqueName } from "@/marketplace/i18n/fineBinderyGlossary";
import { useWorkshopText } from "@/marketplace/i18n/workshopText";

export type Profile = Awaited<ReturnType<typeof getMyFineBinderyProfile>>;
type PortfolioItem = Profile["portfolio"][number];

export async function imageBase64(file: File): Promise<string> {
  if (!["image/jpeg", "image/png"].includes(file.type) || file.size > 8 * 1024 * 1024)
    throw new Error("invalid_image");
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
  return dataUrl.split(",")[1] ?? "";
}

export function ImagePicker({
  title,
  imageUrl,
  inputRef,
  onPick,
}: {
  title: string;
  imageUrl: string | null;
  inputRef: React.RefObject<HTMLInputElement | null>;
  onPick: (file: File) => void;
}) {
  const t = useWorkshopText();
  return (
    <div>
      <p className="text-sm font-semibold">{title}</p>
      {imageUrl ? (
        <img src={imageUrl} alt={title} className="mt-3 h-32 w-full object-cover" />
      ) : (
        <div className="mt-3 flex h-32 items-center justify-center bg-[#efe9de] text-sm text-[#74695d]">
          {t("Aucune image")}
        </div>
      )}
      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg"
        className="sr-only"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) onPick(file);
          event.currentTarget.value = "";
        }}
      />
      <button
        type="button"
        className="mt-3 min-h-11 border border-[#b9ad9d] bg-white px-4 text-sm font-semibold"
        onClick={() => inputRef.current?.click()}
      >
        {imageUrl ? t("Remplacer") : t("Ajouter")}
      </button>
      <p className="mt-2 text-xs text-[#74695d]">{t("JPEG ou PNG, 8 Mo maximum.")}</p>
    </div>
  );
}

export function ChoiceGroup({
  title,
  values,
  options,
  onToggle,
}: {
  title: string;
  values: string[];
  options: readonly { key: string; label: string }[];
  onToggle: (value: string) => void;
}) {
  return (
    <fieldset className="mt-6 border-t border-[#d8d0c4] pt-5">
      <legend className="text-sm font-semibold">{title}</legend>
      <div className="mt-3 flex flex-wrap gap-2">
        {options.map((option) => (
          <label
            key={option.key}
            className={`flex min-h-11 cursor-pointer items-center gap-2 border px-3 text-sm ${values.includes(option.key) ? "border-[#36513e] bg-[#e8eee9] text-[#203529]" : "border-[#cfc5b6] bg-white"}`}
          >
            <input
              type="checkbox"
              checked={values.includes(option.key)}
              onChange={() => onToggle(option.key)}
            />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function PortfolioEditor({
  item,
  onChanged,
  onDeleted,
}: {
  item: PortfolioItem;
  onChanged: (profile: Profile) => void;
  onDeleted: () => Promise<void>;
}) {
  const t = useWorkshopText();
  const { locale } = useFineBinderyWorkspace();
  const saveItem = useServerFn(saveMyFineBinderyPortfolioItem);
  const uploadPhoto = useServerFn(uploadMyFineBinderyPortfolioPhoto);
  const removeItem = useServerFn(deleteMyFineBinderyPortfolioItem);
  const [draft, setDraft] = useState({
    title: item.title,
    description: item.description ?? "",
    year: item.year ? String(item.year) : "",
    techniques: item.techniques ?? [],
    materials: item.materials ?? [],
    publish: item.is_published,
    consent: Boolean(item.publication_consent_at),
  });
  const mutation = useMutation({
    mutationFn: () =>
      saveItem({
        data: {
          id: item.id,
          title: draft.title,
          description: draft.description || null,
          year: draft.year ? Number(draft.year) : null,
          techniques: draft.techniques as (typeof PUBLIC_TECHNIQUES)[number]["key"][],
          materials: draft.materials as (typeof PUBLIC_MATERIALS)[number]["key"][],
          publish: draft.publish,
          consent: draft.consent,
        },
      }),
    onSuccess: onChanged,
  });
  const photo = useMutation({
    mutationFn: async ({ file, side }: { file: File; side: "before" | "after" }) =>
      uploadPhoto({
        data: {
          id: item.id,
          side,
          mimeType: file.type as "image/jpeg" | "image/png",
          imageBase64: await imageBase64(file),
        },
      }),
    onSuccess: onChanged,
  });
  const remove = useMutation({
    mutationFn: () => removeItem({ data: { id: item.id } }),
    onSuccess: onDeleted,
  });
  const toggleValue = (key: "techniques" | "materials", value: string) =>
    setDraft((current) => ({
      ...current,
      [key]: current[key].includes(value)
        ? current[key].filter((itemKey) => itemKey !== value)
        : [...current[key], value],
    }));
  return (
    <article className={CARD}>
      <div className="grid gap-5 sm:grid-cols-2">
        <PortfolioPhoto
          label={t("Avant")}
          url={item.beforePhotoUrl}
          onPick={(file) => photo.mutate({ file, side: "before" })}
        />
        <PortfolioPhoto
          label={t("Après")}
          url={item.afterPhotoUrl}
          onPick={(file) => photo.mutate({ file, side: "after" })}
        />
      </div>
      <div className="mt-5 grid gap-4 sm:grid-cols-[minmax(0,1fr)_8rem]">
        <Field label={t("Titre")} htmlFor={`portfolio-title-${item.id}`}>
          <input
            id={`portfolio-title-${item.id}`}
            className={FIELD}
            value={draft.title}
            onChange={(event) => setDraft((current) => ({ ...current, title: event.target.value }))}
          />
        </Field>
        <Field label={t("Année")} htmlFor={`portfolio-year-${item.id}`}>
          <input
            id={`portfolio-year-${item.id}`}
            inputMode="numeric"
            className={FIELD}
            value={draft.year}
            onChange={(event) => setDraft((current) => ({ ...current, year: event.target.value }))}
          />
        </Field>
      </div>
      <div className="mt-4">
        <Field label={t("Description")} htmlFor={`portfolio-description-${item.id}`}>
          <textarea
            id={`portfolio-description-${item.id}`}
            rows={3}
            className={`${FIELD} h-auto py-3`}
            value={draft.description}
            onChange={(event) =>
              setDraft((current) => ({ ...current, description: event.target.value }))
            }
          />
        </Field>
      </div>
      <ChoiceGroup
        title={t("Techniques")}
        values={draft.techniques}
        options={PUBLIC_TECHNIQUES.map((option) => ({ key: option.key, label: techniqueName(option.key, locale) }))}
        onToggle={(value) => toggleValue("techniques", value)}
      />
      <ChoiceGroup
        title={t("Matières")}
        values={draft.materials}
        options={PUBLIC_MATERIALS.map((option) => ({ key: option.key, label: techniqueName(option.key, locale) }))}
        onToggle={(value) => toggleValue("materials", value)}
      />
      <div className="mt-5 border-t border-[#d8d0c4] pt-5">
        <label className="flex min-h-11 items-start gap-3 text-sm leading-6">
          <input
            className="mt-1"
            type="checkbox"
            checked={draft.consent}
            onChange={(event) =>
              setDraft((current) => ({
                ...current,
                consent: event.target.checked,
                publish: event.target.checked ? current.publish : false,
              }))
            }
          />
          <span>
            {t("Je confirme disposer de l’autorisation nécessaire pour publier ces images. Elles ne révèlent aucune donnée personnelle, conversation, note, prix ou document privé.")}
          </span>
        </label>
        <label className="mt-2 flex min-h-11 items-center gap-3 text-sm font-semibold">
          <input
            type="checkbox"
            checked={draft.publish}
            disabled={!draft.consent || (!item.before_photo_path && !item.after_photo_path)}
            onChange={(event) =>
              setDraft((current) => ({ ...current, publish: event.target.checked }))
            }
          />
          {t("Afficher cette réalisation sur ma page publique")}
        </label>
      </div>
      {(mutation.isError || photo.isError || remove.isError) && (
        <ErrorNote>{t("Cette réalisation n’a pas pu être enregistrée.")}</ErrorNote>
      )}
      <div className="mt-4 flex flex-wrap gap-3">
        <button
          type="button"
          className={PRIMARY_BUTTON}
          onClick={() => mutation.mutate()}
          disabled={mutation.isPending}
        >
          {t("Enregistrer")}
        </button>
        <button
          type="button"
          className="min-h-11 px-3 text-sm font-semibold text-red-800"
          onClick={() => remove.mutate()}
          disabled={remove.isPending}
        >
          {t("Supprimer")}
        </button>
      </div>
    </article>
  );
}

function PortfolioPhoto({
  label,
  url,
  onPick,
}: {
  label: string;
  url: string | null;
  onPick: (file: File) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const t = useWorkshopText();
  return (
    <div>
      <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#74695d]">{label}</p>
      {url ? (
        <img
          src={url}
          alt={t("{label} intervention", { label })}
          className="mt-2 aspect-[4/3] w-full object-cover"
        />
      ) : (
        <div className="mt-2 flex aspect-[4/3] items-center justify-center bg-[#efe9de] text-sm text-[#74695d]">
          {t("Photo : {label}", { label: label.toLowerCase() })}
        </div>
      )}
      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg"
        className="sr-only"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) onPick(file);
          event.currentTarget.value = "";
        }}
      />
      <button
        type="button"
        className="mt-2 min-h-11 border border-[#b9ad9d] bg-white px-3 text-sm font-semibold"
        onClick={() => input.current?.click()}
      >
        {url ? t("Remplacer") : t("Ajouter la photo")}
      </button>
    </div>
  );
}
