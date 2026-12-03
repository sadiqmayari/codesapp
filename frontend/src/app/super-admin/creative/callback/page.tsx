'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { ApiError } from '@/lib/api';
import { useToast } from '@/components/toast';
import { studioOAuthExchange, type PickResult } from '@/lib/admin-creative';
import { SaCard, SaPageHeader, SaSpinner } from '../../_components/sa-ui';
import { AccountPicker } from '../_components/settings';

export const dynamic = 'force-dynamic';

/** LinkedIn / X / TikTok send the browser back here; the code is exchanged ONCE. */
export default function CreativeCallbackPage() {
  const router = useRouter();
  const search = useSearchParams();
  const toast = useToast();
  const done = useRef(false);
  const [pick, setPick] = useState<PickResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fail = useCallback((e: unknown) => {
    toast.error(e instanceof ApiError ? e.userMessage : 'Something went wrong');
  }, [toast]);

  useEffect(() => {
    if (done.current) return;
    done.current = true;
    const err = search.get('error_description') || search.get('error');
    const code = search.get('code');
    const state = search.get('state');
    if (err) { setError(err); return; }
    if (!code || !state) { setError('The sign-in did not return a code. Start again from Settings.'); return; }
    studioOAuthExchange(code, state)
      .then(setPick)
      .catch((e) => setError(e instanceof ApiError ? e.userMessage : 'Sign-in failed'));
  }, [search]);

  const back = () => router.replace('/super-admin/creative?tab=settings');

  return (
    <div style={{ display: 'grid', gap: 16, maxWidth: 640 }}>
      <SaPageHeader title="Connect account" subtitle="Creative studio" />
      {error ? (
        <SaCard>
          <div style={{ display: 'grid', gap: 10 }}>
            <p style={{ margin: 0 }}>{error}</p>
            <div><button className="sa-btn" onClick={back}>Back to settings</button></div>
          </div>
        </SaCard>
      ) : pick ? (
        <AccountPicker pick={pick} fail={fail} onDone={back} />
      ) : (
        <SaSpinner />
      )}
    </div>
  );
}
