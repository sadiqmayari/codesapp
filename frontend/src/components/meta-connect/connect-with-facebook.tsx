'use client';

import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Smartphone } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { BrandMark } from '@/components/icons/brand-logo';
import { useToast } from '@/components/toast';
import { ApiError } from '@/lib/api';
import {
  connectSocial,
  connectWhatsapp,
  getMetaConnectConfig,
  type MetaConnectConfig,
  type WhatsappConnectResult,
} from '@/lib/meta-connect';

/** Loads the public Connect-with-Facebook config once (null = unavailable / still loading). */
export function useMetaConnectConfig() {
  const [cfg, setCfg] = useState<MetaConnectConfig | null>(null);
  const [loaded, setLoaded] = useState(false);
  const reload = useCallback(async () => {
    try {
      setCfg(await getMetaConnectConfig());
    } catch {
      setCfg(null);
    } finally {
      setLoaded(true);
    }
  }, []);
  useEffect(() => {
    void reload();
  }, [reload]);
  return { cfg, loaded, reload };
}

function errText(e: unknown, fallback: string) {
  if (e instanceof ApiError) return e.userMessage;
  if (e instanceof Error && e.message) return e.message;
  return fallback;
}

/**
 * "Connect with Facebook" for WhatsApp (Embedded Signup). Renders nothing
 * until the server has the platform app configured.
 */
export function ConnectWhatsappCard({
  onConnected,
  title = 'Connect with Facebook — the quick way',
  reconnect = false,
  hasOwnNumber = false,
}: {
  onConnected?: (r: WhatsappConnectResult) => void | Promise<void>;
  title?: string;
  reconnect?: boolean;
  /** The workspace already has a number set up the old way (own Meta app) → don't offer this. */
  hasOwnNumber?: boolean;
}) {
  const toast = useToast();
  const { cfg, reload } = useMetaConnectConfig();
  const [busy, setBusy] = useState<'new' | 'app' | null>(null);
  const [result, setResult] = useState<WhatsappConnectResult | null>(null);

  if (!cfg?.whatsapp.available) return null;
  const done = cfg.connected.whatsapp;
  if (hasOwnNumber && !done && !result) return null;

  const run = async (mode: 'new' | 'app') => {
    setBusy(mode);
    try {
      const r = await connectWhatsapp(cfg, { appNumber: mode === 'app' });
      setResult(r);
      toast.success(
        `WhatsApp connected${r.displayPhoneNumber ? `: ${r.displayPhoneNumber}` : ''}`,
      );
      await reload();
      await onConnected?.(r);
    } catch (e) {
      toast.error(errText(e, 'Could not connect WhatsApp'));
    } finally {
      setBusy(null);
    }
  };

  const shown = result
    ? {
        number: result.displayPhoneNumber,
        name: result.verifiedName,
        coexistence: result.coexistence,
        registerError: result.registerError,
      }
    : done
      ? {
          number: done.displayPhoneNumber,
          name: done.verifiedName,
          coexistence: done.coexistence,
          registerError: done.registerError,
        }
      : null;

  return (
    <div className="rounded-2xl border border-brand-200 bg-brand-50/60 p-5 sm:p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-surface shadow-sm">
          <BrandMark brand="whatsapp" />
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="text-base font-semibold text-ink">{title}</h3>
          <p className="mt-1 text-sm text-muted">
            Log in with Facebook, pick your business and your WhatsApp number — CodesApp sets up the rest. No
            Meta developer app, tokens or webhooks to copy.
          </p>
          <ul className="mt-2 space-y-1 text-sm text-muted">
            <li className="flex gap-2">
              <Smartphone size={15} className="mt-0.5 shrink-0 text-brand-600" />
              Already use this number in the WhatsApp Business app? Keep it — you can use the phone app and CodesApp
              at the same time, and your recent chats are copied in.
            </li>
          </ul>
          {shown && (
            <div className="mt-3 rounded-lg border border-line bg-surface px-3 py-2 text-sm">
              <div className="flex items-center gap-2 font-medium text-ink">
                <CheckCircle2 size={15} className="text-brand-600" />
                Connected{shown.number ? ` · ${shown.number}` : ''}
                {shown.name ? <span className="font-normal text-muted">({shown.name})</span> : null}
              </div>
              {shown.coexistence && (
                <p className="mt-1 text-xs text-muted">
                  Also used in the WhatsApp Business app on the phone. Messages sent from the phone show in CodesApp;
                  past chats are being copied in.
                  {done?.historyDeclined
                    ? ' Past chats were not shared, so only new messages appear.'
                    : done?.historyProgress != null
                      ? ` History: ${Math.round(done.historyProgress)}% copied.`
                      : ''}
                </p>
              )}
              {shown.registerError && (
                <p className="mt-1 text-xs text-red-600">
                  The number could not be switched on for sending yet: {shown.registerError}. Check the number in
                  WhatsApp Manager, then connect again.
                </p>
              )}
            </div>
          )}
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Button onClick={() => void run('new')} loading={busy === 'new'} disabled={!!busy}>
              <BrandMark brand="facebook" size="sm" className="!h-5 !w-5 !rounded-md" />
              {done || reconnect ? 'Connect again with Facebook' : 'Connect with Facebook'}
            </Button>
            <Button variant="secondary" onClick={() => void run('app')} loading={busy === 'app'} disabled={!!busy}>
              <Smartphone size={16} />
              Use my WhatsApp Business app number
            </Button>
            <span className="text-xs text-muted">Opens a Facebook window. Allow pop-ups for this site.</span>
          </div>
        </div>
      </div>
    </div>
  );
}

/** "Connect with Facebook" for Pages + Instagram. Renders nothing when unavailable. */
export function ConnectSocialButton({
  onConnected,
  label = 'Connect with Facebook',
}: {
  onConnected?: (r: { account: string | null; missingScopes: string[] }) => void | Promise<void>;
  label?: string;
}) {
  const toast = useToast();
  const { cfg, reload } = useMetaConnectConfig();
  const [busy, setBusy] = useState(false);
  if (!cfg?.social.available) return null;
  const run = async () => {
    setBusy(true);
    try {
      const r = await connectSocial(cfg);
      toast.success(r.account ? `Connected as ${r.account}` : 'Facebook connected');
      await reload();
      await onConnected?.(r);
    } catch (e) {
      toast.error(errText(e, 'Could not connect Facebook'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Button onClick={() => void run()} loading={busy}>
      <BrandMark brand="facebook" size="sm" className="!h-5 !w-5 !rounded-md" />
      {label}
    </Button>
  );
}
