export function Legal({ title, updated, sections }: {
  title: string; updated: string; sections: { id: string; heading: string; body: React.ReactNode }[];
}) {
  return (
    <article className="mx-auto max-w-3xl bg-white p-4 text-sm leading-relaxed sm:p-6">
      <h1>{title}</h1>
      <p className="text-xs text-muted">Last updated {updated}</p>
      <nav aria-label="Contents" className="my-3 flex flex-wrap gap-x-3 gap-y-1 border-y border-line py-2">
        {sections.map((s) => <a key={s.id} href={`#${s.id}`} className="link">{s.heading}</a>)}
      </nav>
      {sections.map((s, i) => (
        <section key={s.id} id={s.id} className="mt-4 scroll-mt-24 [&_ul]:list-disc [&_ul]:pl-5 [&_p]:mt-2">
          <h2 className="text-base">{i + 1}. {s.heading}</h2>
          {s.body}
        </section>
      ))}
    </article>
  );
}
