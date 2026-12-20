/**
 * La facture de solde d'exemple (vrai générateur PDF, données fictives « Atelier du Quai »,
 * issue du devis d'exemple du héros) : elle montre ce que devient le devis une fois le travail fait.
 * Commune à mareliure.fr et à Fine Bindery ; chaque site fournit ses textes.
 */
export const INVOICE_SHOWCASE_IMAGE = { file: "/photos/product/facture-exemple", width: 800, height: 1131 } as const;

export interface InvoiceShowcaseCopy {
  title: string;
  points: ReadonlyArray<readonly [string, string]>;
  alt: string;
  caption: string;
}

export function InvoiceShowcase({ copy }: { copy: InvoiceShowcaseCopy }) {
  const { file, width, height } = INVOICE_SHOWCASE_IMAGE;
  return (
    <div className="mt-16 grid items-start gap-12 border-t border-mr-rule pt-12 lg:mt-20 lg:grid-cols-12 lg:gap-16 lg:pt-16">
      <div className="lg:col-span-6">
        <h3 className="mr-title text-[1.5rem] text-mr-ink sm:text-[1.75rem]">{copy.title}</h3>
        <dl className="mt-8 divide-y divide-mr-rule border-y border-mr-rule">
          {copy.points.map(([term, body]) => (
            <div key={term} className="grid gap-1 py-4 sm:grid-cols-[10rem_1fr] sm:gap-6">
              <dt className="mr-heading text-mr-ink">{term}</dt>
              <dd className="mr-body">{body}</dd>
            </div>
          ))}
        </dl>
      </div>
      <figure className="mx-auto w-full max-w-[24rem] sm:max-w-[26rem] lg:col-span-5 lg:col-start-8 lg:mx-0 lg:max-w-none">
        <div className="overflow-hidden rounded-[2px] border border-mr-rule-strong/70 bg-white shadow-[0_1px_2px_rgba(23,19,15,0.06),0_24px_48px_-28px_rgba(23,19,15,0.45)] lg:-rotate-[0.6deg]">
          <img
            src={`${file}-800.webp`}
            srcSet={`${file}-480.webp 480w, ${file}-800.webp 800w`}
            sizes="(min-width: 1024px) 420px, (min-width: 640px) 416px, 384px"
            width={width}
            height={height}
            alt={copy.alt}
            loading="lazy"
            decoding="async"
            className="block h-auto w-full"
          />
        </div>
        <figcaption className="mr-meta mt-3">{copy.caption}</figcaption>
      </figure>
    </div>
  );
}
