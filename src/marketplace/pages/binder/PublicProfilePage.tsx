/**
 * « Ma page atelier » : l'atelier crée sa page seul, en trois étapes — qui il est, ce qu'il
 * fait, puis l'aperçu et la publication. Seul l'indispensable est visible d'emblée ; le reste
 * se complète quand il veut. Les règles de chaque étape vivent dans `profileSteps`.
 */
import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  createMyFineBinderyPortfolioItem,
  getMyFineBinderyProfile,
  saveMyFineBinderyProfile,
  setMyFineBinderyProfilePublication,
  uploadMyFineBinderyProfileImage,
} from "@/marketplace/services/fineBinderyProfile.data.functions";
import { getMyWorks } from "@/marketplace/services/binderWorks.data.functions";
import { BINDER_SKILLS } from "@/marketplace/binders/skills";
import {
  PUBLIC_LANGUAGES,
  PUBLIC_MATERIALS,
  PUBLIC_TECHNIQUES,
} from "@/marketplace/binders/fineBinderyProfile";
import {
  firstIncompleteStep,
  PROFILE_STEPS,
  profileDraftMissing,
  profileSaveValues,
  stepMissing,
  type ProfileStep,
} from "@/marketplace/binders/profileSteps";
import { workshopCanWork } from "@/marketplace/binders/workshopStatus";
import { FineBinderyWorkshopPage } from "@/marketplace/pages/fineBindery/PublicWorkshopPages";
import { useFineBinderyWorkspace } from "@/marketplace/i18n/FineBinderyWorkspaceContext";
import { fineBinderyProfilePath } from "@/marketplace/i18n/fineBinderyLocale";
import { languageName, specialtyName, techniqueName } from "@/marketplace/i18n/fineBinderyGlossary";
import { hasWorkshopText, useWorkshopText } from "@/marketplace/i18n/workshopText";
import { wt } from "@/marketplace/i18n/workshopTextMarker";
import { BinderLoading, BinderPageHeader, BinderSectionTitle } from "./BinderPageUi";
import { CARD, ErrorNote, FIELD, Field, PRIMARY_BUTTON } from "./quotes/quoteUi";
import {
  ChoiceGroup,
  imageBase64,
  ImagePicker,
  PortfolioEditor,
  type Profile,
} from "./publicProfileFields";

const PROFILE_KEY = ["marketplace", "binder", "public-profile"] as const;
const SECONDARY_BUTTON =
  "inline-flex min-h-11 items-center justify-center border border-[#7a2230] px-4 text-sm font-semibold text-[#5f1b27] disabled:opacity-50";
const GENERIC_ERROR = wt("L’action n’a pas pu être enregistrée. Vérifiez les champs et les images.");

type Brand = "finebindery" | "mareliure";
type Locale = "en" | "fr" | "de" | "it" | "es";

export function PublicProfilePage() {
  const { locale, isFineBindery } = useFineBinderyWorkspace();
  const t = useWorkshopText();
  const load = useServerFn(getMyFineBinderyProfile);
  const query = useQuery({ queryKey: PROFILE_KEY, queryFn: () => load() });
  if (query.isPending) return <BinderLoading label={t("Préparation de votre profil public…")} />;
  if (query.isError || !query.data)
    return <ErrorNote>{t("Votre profil public n’a pas pu être chargé.")}</ErrorNote>;
  return (
    <PublicProfileEditor
      key={query.data.id}
      profile={query.data}
      locale={locale}
      brand={isFineBindery ? "finebindery" : "mareliure"}
    />
  );
}

/** Les champs saisis restent ici d'une étape à l'autre ; photos et statut viennent du serveur. */
function textFields(profile: Profile, locale: Locale) {
  return {
    workshopName: profile.workshopName,
    professionalName: profile.professionalName,
    city: profile.city,
    postalCode: profile.postalCode,
    countryCode: profile.countryCode,
    professionalEmail: profile.professionalEmail,
    professionalPhone: profile.professionalPhone,
    websiteUrl: profile.websiteUrl,
    instagramUrl: profile.instagramUrl,
    bio: profile.bio,
    training: profile.training,
    philosophy: profile.philosophy,
    languages: (profile.languages.length ? profile.languages : [locale]) as string[],
    skills: profile.skills,
    techniqueKeys: profile.techniqueKeys as string[],
    materialKeys: profile.materialKeys as string[],
  };
}
type Draft = ReturnType<typeof textFields>;

function PublicProfileEditor({
  profile,
  locale,
  brand,
}: {
  profile: Profile;
  locale: Locale;
  brand: Brand;
}) {
  const t = useWorkshopText();
  const queryClient = useQueryClient();
  const saveProfile = useServerFn(saveMyFineBinderyProfile);
  const publishProfile = useServerFn(setMyFineBinderyProfilePublication);
  const uploadProfileImage = useServerFn(uploadMyFineBinderyProfileImage);
  const [draft, setDraft] = useState<Draft>(() => textFields(profile, locale));
  const [step, setStep] = useState<ProfileStep>(() => firstIncompleteStep(textFields(profile, locale)));
  const [notice, setNotice] = useState("");
  const logoInput = useRef<HTMLInputElement>(null);
  const workshopInput = useRef<HTMLInputElement>(null);
  const top = useRef<HTMLDivElement>(null);

  const published = profile.profileStatus === "published";
  const suspended = !workshopCanWork(profile.approvalStatus);
  const missing = profileDraftMissing(draft);
  const apply = (next: Profile) => queryClient.setQueryData(PROFILE_KEY, next);
  const set = (patch: Partial<Draft>) => {
    setNotice("");
    setDraft((current) => ({ ...current, ...patch }));
  };
  const toggle = (key: "languages" | "skills" | "techniqueKeys" | "materialKeys", value: string) => {
    const values = draft[key];
    set({ [key]: values.includes(value) ? values.filter((item) => item !== value) : [...values, value] });
  };
  const goTo = (next: ProfileStep) => {
    setStep(next);
    top.current?.scrollIntoView({ block: "start" });
  };
  const persist = async () => {
    const next = await saveProfile({ data: profileSaveValues(draft, profile.bio, locale) });
    apply(next);
    return next;
  };

  const save = useMutation({
    mutationFn: async (_then: ProfileStep | null) => persist(),
    // Un refus de publication précédent ne doit pas rester affiché après un nouvel enregistrement.
    onMutate: () => publication.reset(),
    onSuccess: (_next, then) => {
      if (then) goTo(then);
      else setNotice(t("Modifications enregistrées"));
    },
  });
  const publication = useMutation({
    mutationFn: async (publish: boolean) => {
      if (publish) await persist();
      return publishProfile({ data: { publish } });
    },
    onSuccess: (next) => {
      apply(next);
      setNotice(next.profileStatus === "published" ? t("Votre page est en ligne.") : t("Votre page n’est plus en ligne."));
    },
  });
  const image = useMutation({
    mutationFn: async ({ file, target }: { file: File; target: "logo" | "workshop" }) =>
      uploadProfileImage({
        data: {
          target,
          mimeType: file.type as "image/jpeg" | "image/png",
          imageBase64: await imageBase64(file),
        },
      }),
    onSuccess: apply,
  });

  const busy = save.isPending || publication.isPending;
  const error = save.error ?? publication.error ?? image.error;
  const errorMessage = error instanceof Error && hasWorkshopText(error.message) ? error.message : GENERIC_ERROR;
  const publicUrl = profile.slug
    ? brand === "mareliure"
      ? "https://mareliure.fr/ateliers/" + profile.slug
      : "https://finebindery.com" + fineBinderyProfilePath(locale, profile.slug)
    : null;

  const publicPreview = {
    ...profileSaveValues(draft, draft.bio, locale),
    bio: draft.bio,
    slug: profile.slug ?? "apercu",
    logoUrl: profile.logoUrl,
    workshopPhotoUrl: profile.workshopPhotoUrl,
    skills: draft.skills.map((slug) => ({
      slug,
      label: BINDER_SKILLS.find((skill) => skill.slug === slug)?.label ?? slug,
      labelEn: slug,
    })),
    portfolio: profile.portfolio.filter((item) => item.is_published),
    request: { source: "finebindery_profile" as const, referralSlug: profile.slug ?? "apercu" },
  };

  const stepActions = (current: 1 | 2) => {
    const todo = stepMissing(draft, current);
    return (
      <div className="flex flex-wrap items-center gap-3">
        {current === 2 && (
          <button type="button" className={SECONDARY_BUTTON} onClick={() => goTo(1)}>
            {t("Retour")}
          </button>
        )}
        <button
          type="button"
          className={PRIMARY_BUTTON}
          disabled={busy || todo.length > 0}
          onClick={() => save.mutate((current + 1) as ProfileStep)}
        >
          {save.isPending ? t("Enregistrement…") : t("Enregistrer et continuer")}
        </button>
        {todo.length > 0 && (
          <p className="text-sm text-[#74695d]">
            {t("À compléter : {fields}.", { fields: todo.map((field) => t(field)).join(", ") })}
          </p>
        )}
      </div>
    );
  };

  return (
    <div ref={top} className="space-y-7">
      <BinderPageHeader
        eyebrow={brand === "mareliure" ? "Ma Reliure" : "Fine Bindery"}
        title={t("Ma page atelier")}
        description={t("Trois étapes pour présenter votre atelier et recevoir des demandes. Vous pourrez tout modifier ensuite.")}
        action={
          published && publicUrl ? (
            <a href={publicUrl} target="_blank" rel="noreferrer" className={SECONDARY_BUTTON}>
              {t("Voir ma page publique")}
            </a>
          ) : undefined
        }
      />

      <nav aria-label={t("Étapes")}>
        <ol className="grid gap-2 sm:grid-cols-3">
          {PROFILE_STEPS.map((label, index) => {
            const number = (index + 1) as ProfileStep;
            const active = number === step;
            const done = number === 3 ? published : stepMissing(draft, number).length === 0;
            return (
              <li key={label}>
                <button
                  type="button"
                  aria-current={active ? "step" : undefined}
                  onClick={() => goTo(number)}
                  className={`flex min-h-14 w-full items-center gap-3 border px-4 text-left text-sm font-semibold ${active ? "border-[#7a2230] bg-[#fffdf8] text-[#5f1b27]" : "border-[#d8d0c4] bg-transparent text-[#3d362f]"}`}
                >
                  <span
                    aria-hidden
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs ${done ? "bg-[#36513e] text-white" : active ? "bg-[#7a2230] text-white" : "bg-[#efe9de]"}`}
                  >
                    {done ? "✓" : number}
                  </span>
                  {t(label)}
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      {error && <ErrorNote>{t(errorMessage)}</ErrorNote>}

      {step === 1 && (
        <>
          <section className={CARD}>
            <BinderSectionTitle
              title={t("Votre atelier")}
              detail={t("Les coordonnées saisies ici sont destinées à être publiques.")}
            />
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <Field label={t("Nom de l’atelier")} htmlFor="public-workshop">
                <input
                  id="public-workshop"
                  className={FIELD}
                  value={draft.workshopName}
                  onChange={(event) => set({ workshopName: event.target.value })}
                />
              </Field>
              <Field label={t("Votre nom")} htmlFor="public-name">
                <input
                  id="public-name"
                  className={FIELD}
                  value={draft.professionalName}
                  onChange={(event) => set({ professionalName: event.target.value })}
                />
              </Field>
              <Field label={t("Ville")} htmlFor="public-city">
                <input
                  id="public-city"
                  className={FIELD}
                  value={draft.city}
                  onChange={(event) => set({ city: event.target.value })}
                />
              </Field>
              <Field label={t("Code postal")} htmlFor="public-postal">
                <input
                  id="public-postal"
                  className={FIELD}
                  value={draft.postalCode ?? ""}
                  onChange={(event) => set({ postalCode: event.target.value || null })}
                />
              </Field>
              <Field label={t("E-mail professionnel")} htmlFor="public-email">
                <input
                  id="public-email"
                  type="email"
                  className={FIELD}
                  value={draft.professionalEmail ?? ""}
                  onChange={(event) => set({ professionalEmail: event.target.value || null })}
                />
              </Field>
              <Field label={t("Téléphone professionnel")} htmlFor="public-phone">
                <input
                  id="public-phone"
                  type="tel"
                  className={FIELD}
                  value={draft.professionalPhone ?? ""}
                  onChange={(event) => set({ professionalPhone: event.target.value || null })}
                />
              </Field>
            </div>
            <div className="mt-5 border-t border-[#d8d0c4] pt-5 sm:max-w-sm">
              <ImagePicker
                title={t("Photo de l’atelier")}
                imageUrl={profile.workshopPhotoUrl}
                inputRef={workshopInput}
                onPick={(file) => image.mutate({ file, target: "workshop" })}
              />
            </div>
            <Optional title={t("Logo, site internet et Instagram (facultatif)")}>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label={t("Site internet")} htmlFor="public-website">
                  <input
                    id="public-website"
                    inputMode="url"
                    className={FIELD}
                    placeholder="www.…"
                    value={draft.websiteUrl ?? ""}
                    onChange={(event) => set({ websiteUrl: event.target.value || null })}
                  />
                </Field>
                <Field label="Instagram" htmlFor="public-instagram">
                  <input
                    id="public-instagram"
                    inputMode="url"
                    className={FIELD}
                    placeholder="instagram.com/…"
                    value={draft.instagramUrl ?? ""}
                    onChange={(event) => set({ instagramUrl: event.target.value || null })}
                  />
                </Field>
                <ImagePicker
                  title="Logo"
                  imageUrl={profile.logoUrl}
                  inputRef={logoInput}
                  onPick={(file) => image.mutate({ file, target: "logo" })}
                />
              </div>
            </Optional>
          </section>
          {stepActions(1)}
        </>
      )}

      {step === 2 && (
        <>
          <section className={CARD}>
            <BinderSectionTitle
              title={t("Votre travail")}
              detail={t("Quelques phrases à votre voix : qui vous êtes, ce que vous faites, comment vous travaillez.")}
            />
            <div className="mt-5">
              <Field label={t("Présentation")} htmlFor="public-bio">
                <textarea
                  id="public-bio"
                  rows={6}
                  className={`${FIELD} h-auto py-3`}
                  value={draft.bio}
                  onChange={(event) => set({ bio: event.target.value })}
                />
              </Field>
            </div>
            <ChoiceGroup
              title={t("Spécialités")}
              values={draft.skills}
              options={BINDER_SKILLS.map((item) => ({ key: item.slug, label: specialtyName(item.slug, locale) }))}
              onToggle={(value) => toggle("skills", value)}
            />
            <ChoiceGroup
              title={t("Langues")}
              values={draft.languages}
              options={PUBLIC_LANGUAGES.map((item) => ({ key: item.code, label: languageName(item.code, locale) }))}
              onToggle={(value) => toggle("languages", value)}
            />
            <Optional title={t("Parcours, techniques et matières (facultatif)")}>
              <div className="space-y-4">
                <Field label={t("Parcours")} htmlFor="public-training">
                  <textarea
                    id="public-training"
                    rows={4}
                    className={`${FIELD} h-auto py-3`}
                    value={draft.training ?? ""}
                    onChange={(event) => set({ training: event.target.value || null })}
                  />
                </Field>
                <Field label={t("Approche et philosophie")} htmlFor="public-philosophy">
                  <textarea
                    id="public-philosophy"
                    rows={4}
                    className={`${FIELD} h-auto py-3`}
                    value={draft.philosophy ?? ""}
                    onChange={(event) => set({ philosophy: event.target.value || null })}
                  />
                </Field>
              </div>
              <ChoiceGroup
                title={t("Techniques principales")}
                values={draft.techniqueKeys}
                options={PUBLIC_TECHNIQUES.map((item) => ({ key: item.key, label: techniqueName(item.key, locale) }))}
                onToggle={(value) => toggle("techniqueKeys", value)}
              />
              <ChoiceGroup
                title={t("Matières principales")}
                values={draft.materialKeys}
                options={PUBLIC_MATERIALS.map((item) => ({ key: item.key, label: techniqueName(item.key, locale) }))}
                onToggle={(value) => toggle("materialKeys", value)}
              />
            </Optional>
          </section>
          {stepActions(2)}
        </>
      )}

      {step === 3 && (
        <>
          <section className={CARD}>
            <BinderSectionTitle
              title={published ? t("Votre page est en ligne.") : t("Vérifiez, puis publiez")}
              detail={
                suspended
                  ? t("Cet atelier est suspendu : la page ne peut pas être publiée.")
                  : missing.length
                    ? t("À compléter : {fields}.", { fields: missing.map((field) => t(field)).join(", ") })
                    : published
                      ? t("Après une modification, enregistrez pour mettre la page à jour.")
                      : t("Voici ce que verront vos clients. Rien n’est en ligne tant que vous n’avez pas publié.")
              }
            />
            <div className="mt-5 flex flex-wrap items-center gap-3">
              {published ? (
                <>
                  <button
                    type="button"
                    className={PRIMARY_BUTTON}
                    disabled={busy || missing.length > 0}
                    onClick={() => save.mutate(null)}
                  >
                    {t("Enregistrer les modifications")}
                  </button>
                  <button
                    type="button"
                    className={SECONDARY_BUTTON}
                    disabled={busy}
                    onClick={() => publication.mutate(false)}
                  >
                    {t("Retirer ma vitrine")}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className={PRIMARY_BUTTON}
                  disabled={busy || missing.length > 0 || suspended}
                  onClick={() => publication.mutate(true)}
                >
                  {publication.isPending ? t("Publication…") : t("Publier ma page")}
                </button>
              )}
              {missing.length > 0 && (
                <button
                  type="button"
                  className={SECONDARY_BUTTON}
                  onClick={() => goTo(stepMissing(draft, 1).length ? 1 : 2)}
                >
                  {t("Compléter")}
                </button>
              )}
              {notice && (
                <span role="status" className="text-sm text-emerald-700">
                  {notice}
                </span>
              )}
            </div>
            {published && publicUrl && <ShareLink url={publicUrl} />}
          </section>

          {missing.length === 0 && (
            <div className="border border-[#d8d0c4]">
              <FineBinderyWorkshopPage
                profile={publicPreview}
                locale={brand === "mareliure" ? "fr" : locale}
                brand={brand}
                preview
              />
            </div>
          )}

          <Portfolio profile={profile} />
        </>
      )}
    </div>
  );
}

function Optional({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <details className="mt-6 border-t border-[#d8d0c4] pt-3">
      <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-[#5f1b27]">
        {title}
      </summary>
      <div className="mt-3">{children}</div>
    </details>
  );
}

function ShareLink({ url }: { url: string }) {
  const t = useWorkshopText();
  const [copied, setCopied] = useState(false);
  return (
    <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-[#d8d0c4] pt-5">
      <span className="break-all font-mono text-xs">{url}</span>
      <button
        type="button"
        className={SECONDARY_BUTTON}
        onClick={() => void navigator.clipboard.writeText(url).then(() => setCopied(true))}
      >
        {copied ? t("Lien copié") : t("Copier le lien")}
      </button>
    </div>
  );
}

function Portfolio({ profile }: { profile: Profile }) {
  const t = useWorkshopText();
  const queryClient = useQueryClient();
  const createPortfolio = useServerFn(createMyFineBinderyPortfolioItem);
  const loadWorks = useServerFn(getMyWorks);
  const works = useQuery({
    queryKey: ["binder", "works", "public-profile"],
    queryFn: () => loadWorks({ data: {} }),
  });
  const [title, setTitle] = useState("");
  const [sourceWorkId, setSourceWorkId] = useState("");
  const refresh = () => queryClient.invalidateQueries({ queryKey: PROFILE_KEY });
  const create = useMutation({
    mutationFn: () => createPortfolio({ data: { title, sourceWorkId: sourceWorkId || null } }),
    onSuccess: async () => {
      setTitle("");
      setSourceWorkId("");
      await refresh();
    },
  });
  return (
    <section className="space-y-5">
      <BinderSectionTitle
        title={t("Réalisations")}
        detail={t("Facultatif : montrez quelques travaux. Une réalisation reste privée tant que vous n’avez pas confirmé sa publication.")}
        count={profile.portfolio.length}
      />
      <form
        className="grid gap-3 sm:grid-cols-[minmax(0,0.85fr)_minmax(0,1fr)_auto] sm:items-end"
        onSubmit={(event) => {
          event.preventDefault();
          if (title.trim()) create.mutate();
        }}
      >
        <Field label={t("Partir d’un ouvrage (facultatif)")} htmlFor="portfolio-source-work">
          <select
            id="portfolio-source-work"
            className={FIELD}
            value={sourceWorkId}
            onChange={(event) => {
              const id = event.target.value;
              setSourceWorkId(id);
              const work = works.data?.find((candidate) => candidate.id === id);
              if (work) setTitle(work.title);
            }}
          >
            <option value="">{t("Réalisation indépendante")}</option>
            {works.data?.map((work) => (
              <option key={work.id} value={work.id}>
                {work.reference} · {work.title}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t("Titre de la réalisation")} htmlFor="portfolio-new-title">
          <input
            id="portfolio-new-title"
            className={FIELD}
            placeholder={t("Ex. Restauration d’un plein cuir du XIXe siècle")}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
          />
        </Field>
        <button type="submit" className={PRIMARY_BUTTON} disabled={!title.trim() || create.isPending}>
          {t("Ajouter")}
        </button>
      </form>
      {create.isError && <ErrorNote>{t(GENERIC_ERROR)}</ErrorNote>}
      <div className="space-y-5">
        {profile.portfolio.map((item) => (
          <PortfolioEditor
            key={item.id}
            item={item}
            onChanged={(next) => queryClient.setQueryData(PROFILE_KEY, next)}
            onDeleted={async () => {
              await refresh();
            }}
          />
        ))}
      </div>
    </section>
  );
}
