interface PlaceholderPageProps {
  title: string;
  owner: string;
  detail: string;
}

export function PlaceholderPage({ title, owner, detail }: PlaceholderPageProps) {
  return (
    <section className="rounded-xl border border-slate-300 bg-white p-6 shadow-sm">
      <p className="text-sm font-semibold uppercase tracking-wide text-slate-500">{owner}</p>
      <h1 className="mt-2 text-3xl font-bold text-slate-900">{title}</h1>
      <p className="mt-3 max-w-2xl text-lg text-slate-700">{detail}</p>
    </section>
  );
}
