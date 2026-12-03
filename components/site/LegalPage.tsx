import type { LegalDoc } from "@/lib/site/legal";

/** A plain, readable page for the Privacy policy and the Terms. */
export function LegalPage({ doc }: { doc: LegalDoc }) {
  return (
    <>
      <section className="relative px-4 pb-6 pt-16 text-center">
        <div className="pointer-events-none absolute inset-0 bg-glow" />
        <h1 className="relative text-5xl font-extrabold tracking-display md:text-6xl">{doc.title}</h1>
        <p className="relative mx-auto mt-4 max-w-2xl text-muted-foreground">{doc.intro}</p>
        <p className="relative mt-2 text-xs text-muted-foreground">Last updated {doc.updated}</p>
      </section>
      <article className="mx-auto max-w-3xl space-y-8 px-4 pb-24 pt-6">
        {doc.sections.map((s) => (
          <section key={s.heading}>
            <h2 className="text-2xl font-bold tracking-tight">{s.heading}</h2>
            {s.paragraphs?.map((p) => <p key={p} className="mt-3 leading-relaxed text-muted-foreground">{p}</p>)}
            {s.bullets ? (
              <ul className="mt-3 list-disc space-y-2 pl-5 text-muted-foreground">
                {s.bullets.map((b) => <li key={b} className="leading-relaxed">{b}</li>)}
              </ul>
            ) : null}
          </section>
        ))}
      </article>
    </>
  );
}
