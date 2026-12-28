'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Compass, Plus, Search, X } from 'lucide-react';
import { Card, CardBody } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { SkeletonRows } from '@/components/ui/skeleton';
import { useToast } from '@/components/toast';
import { ApiError } from '@/lib/api';
import { addSuggestion, getSettings, getSuggestions, ignoreSuggestion, runDiscovery, type Suggestion } from '@/lib/competitors';
import { CompetitorAvatar, ago } from '@/components/competitors/shared';
import { useDesign } from '@/lib/design';
import { DiscoverNew } from '@/components/new/competitors/discover-new';

export default function DiscoverPage() {
  const toast = useToast();
  const design = useDesign();
  const [rows, setRows] = useState<Suggestion[] | null>(null);
  const [keywords, setKeywords] = useState<string[]>([]);
  const [running, setRunning] = useState(false);
  const [busy, setBusy] = useState<number | null>(null);

  const load = useCallback(async () => {
    try {
      const [s, st] = await Promise.all([getSuggestions(), getSettings()]);
      setRows(s);
      setKeywords(st.keywords);
    } catch {
      setRows([]);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const run = async () => {
    setRunning(true);
    try {
      const r = await runDiscovery();
      if (r.error) toast.error(r.error);
      else toast.success(r.found ? `Found ${r.found} new brand${r.found === 1 ? '' : 's'} (searched: ${r.keywords.join(', ')})` : `Nothing new for: ${r.keywords.join(', ')}`);
      await load();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Search failed');
    } finally {
      setRunning(false);
    }
  };
  const act = async (s: Suggestion, kind: 'add' | 'ignore') => {
    setBusy(s.id);
    try {
      if (kind === 'add') {
        await addSuggestion(s.id);
        toast.success(`${s.name} added — reading them now`);
      } else await ignoreSuggestion(s.id);
      setRows((p) => (p ?? []).filter((x) => x.id !== s.id));
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not do that');
    } finally {
      setBusy(null);
    }
  };

  if (design === 'new') return <DiscoverNew rows={rows} keywords={keywords} running={running} busy={busy} onRun={() => void run()} onAct={(s, kind) => void act(s, kind)} />;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-sm text-muted">
          Brands running ads for the same products as you, found in the Facebook ad library once a week.{' '}
          {keywords.length ? `Searching: ${keywords.join(', ')}.` : 'Keywords are taken from your best sellers — set your own in '}
          {!keywords.length && (
            <Link href="/competitors/settings" className="font-semibold text-brand-700">
              Settings
            </Link>
          )}
        </p>
        <Button onClick={() => void run()} loading={running}>
          <Search className="h-4 w-4" /> Search now
        </Button>
      </div>
      {rows == null ? (
        <SkeletonRows rows={5} />
      ) : rows.length === 0 ? (
        <EmptyState icon={Compass} title="No suggestions waiting" description="Run a search, or wait for the weekly one. Brands you already track or ignored are never suggested again." />
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {rows.map((s) => (
            <Card key={s.id}>
              <CardBody className="space-y-2">
                <div className="flex items-center gap-3">
                  <CompetitorAvatar name={s.name} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-bold text-ink">{s.name}</p>
                    <p className="truncate text-xs text-muted">
                      {s.website ?? 'no website found'} · found {ago(s.at)}
                    </p>
                  </div>
                </div>
                <p className="text-sm text-ink">{s.reason}</p>
                {s.sample?.copy && <p className="line-clamp-3 rounded-lg bg-sunken p-2 text-xs text-muted">“{s.sample.copy}”</p>}
                <div className="flex gap-2 pt-1">
                  <Button size="sm" onClick={() => void act(s, 'add')} loading={busy === s.id}>
                    <Plus className="h-3.5 w-3.5" /> Track
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => void act(s, 'ignore')} disabled={busy === s.id}>
                    <X className="h-3.5 w-3.5" /> Not a competitor
                  </Button>
                  {s.fbPage && (
                    <a className="ml-auto self-center text-xs font-semibold text-muted hover:text-ink" href={`https://www.facebook.com/ads/library/?view_all_page_id=${s.fbPage}`} target="_blank" rel="noreferrer">
                      See their ads
                    </a>
                  )}
                </div>
              </CardBody>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
