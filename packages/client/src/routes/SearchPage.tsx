import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { GRIEVANCE_STATUSES, type Cabinet, type Drawer, type GrievanceStatus, type SearchHit } from '@gfs/shared';
import { api, errorMessage } from '../api/client';
import { SnippetText } from '../components/SnippetText';
import { Button, Card, Field, Notice, PageTitle, SelectInput, StatusBadge, TextInput } from '../components/ui';
import { fileHref } from '../lib/format';
import { useHallStatus } from '../components/HallStatus';

export function SearchPage() {
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState(params.get('q') ?? '');
  const [cabinet, setCabinet] = useState(params.get('cabinet') ?? '');
  const [drawer, setDrawer] = useState(params.get('drawer') ?? '');
  const [status, setStatus] = useState(params.get('status') ?? '');
  const [cabinets, setCabinets] = useState<Cabinet[]>([]);
  const [drawers, setDrawers] = useState<Drawer[]>([]);
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [searched, setSearched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { settings } = useHallStatus();
  const lastSearchKey = useRef('');

  useEffect(() => {
    api.listCabinets().then(setCabinets).catch(() => setCabinets([]));
  }, [settings?.rootPath]);

  useEffect(() => {
    if (!cabinet) {
      setDrawers([]);
      return;
    }
    api.listDrawers(cabinet).then(setDrawers).catch(() => setDrawers([]));
  }, [cabinet]);

  const runSearch = async (nextQ = q, nextCabinet = cabinet, nextDrawer = drawer, nextStatus = status) => {
    const query = nextQ.trim();
    if (!query) {
      setError('Type a member name, grievance number, or a word from a scanned page.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const response = await api.search({
        q: query,
        cabinet: nextCabinet || undefined,
        drawer: nextDrawer || undefined,
        status: (nextStatus || undefined) as GrievanceStatus | undefined,
        limit: 50,
      });
      setHits(response.hits);
      setSearched(true);
      const next = new URLSearchParams();
      next.set('q', query);
      if (nextCabinet) next.set('cabinet', nextCabinet);
      if (nextDrawer) next.set('drawer', nextDrawer);
      if (nextStatus) next.set('status', nextStatus);
      setParams(next, { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    const initial = params.get('q');
    const key = params.toString();
    if (!initial || key === lastSearchKey.current) {
      return;
    }
    lastSearchKey.current = key;
    setQ(initial);
    void runSearch(initial, params.get('cabinet') ?? '', params.get('drawer') ?? '', params.get('status') ?? '');
    // Re-run when the header search changes the query string.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    void runSearch();
  };

  return (
    <div>
      <PageTitle title="Search" detail="Find a grievance by member name, grievance number, or any word read from a scanned page." />
      <Card>
        <form onSubmit={onSubmit} className="grid gap-4">
          <Field label="Search">
            <TextInput
              value={q}
              onChange={(event) => setQ(event.target.value)}
              placeholder="Search member name, grievance #, or any scanned word..."
            />
          </Field>
          <div className="grid gap-4 md:grid-cols-3">
            <Field label="Cabinet">
              <SelectInput
                value={cabinet}
                onChange={(event) => {
                  setCabinet(event.target.value);
                  setDrawer('');
                }}
              >
                <option value="">All Cabinets</option>
                {cabinets.map((item) => (
                  <option key={item.name} value={item.name}>
                    {item.name}
                  </option>
                ))}
              </SelectInput>
            </Field>
            <Field label="Drawer">
              <SelectInput value={drawer} onChange={(event) => setDrawer(event.target.value)} disabled={!cabinet}>
                <option value="">All Drawers</option>
                {drawers.map((item) => (
                  <option key={item.name} value={item.name}>
                    {item.name}
                  </option>
                ))}
              </SelectInput>
            </Field>
            <Field label="Status">
              <SelectInput value={status} onChange={(event) => setStatus(event.target.value)}>
                <option value="">Any status</option>
                {GRIEVANCE_STATUSES.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </SelectInput>
            </Field>
          </div>
          <div>
            <Button type="submit" disabled={busy}>
              {busy ? 'Searching…' : 'Search'}
            </Button>
          </div>
        </form>
      </Card>

      {error ? (
        <div className="mt-4">
          <Notice tone="error">{error}</Notice>
        </div>
      ) : null}

      <div className="mt-5 grid gap-3">
        {searched && hits.length === 0 ? (
          <Card>
            <p className="text-lg">No matches. Try a shorter name or a different word.</p>
          </Card>
        ) : null}
        {hits.map((hit) => {
          const href =
            hit.cabinet && hit.drawer && hit.file
              ? fileHref(hit.cabinet, hit.drawer, hit.file, hit.document ?? undefined)
              : hit.cabinet && hit.drawer
                ? fileHref(hit.cabinet, hit.drawer)
                : hit.cabinet
                  ? fileHref(hit.cabinet)
                  : '/';
          return (
            <Card key={`${hit.relativePath}-${hit.title}-${hit.rank}`}>
              <Link to={href} className="block">
                <p className="text-sm font-bold uppercase tracking-wide text-steel">
                  {[hit.cabinet, hit.drawer, hit.file].filter(Boolean).join(' / ') || 'Filing Cabinets'}
                </p>
                <h2 className="mt-1 text-2xl font-bold text-navy-dark">{hit.title}</h2>
                {hit.document ? <p className="mt-1 text-base font-semibold">PDF: {hit.document}</p> : null}
                <div className="mt-2">
                  <StatusBadge status={hit.status} />
                </div>
                <div className="mt-3">
                  <SnippetText text={hit.snippet} />
                </div>
                <p className="mt-3 text-base font-bold text-navy">Open this File</p>
              </Link>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
