'use client';

import { useCallback, useEffect, useState } from 'react';
import { KeyRound, Plus } from 'lucide-react';
import { useToast } from '@/components/toast';
import { Badge, type BadgeTone } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { ConfirmDialog } from '@/components/ui/modal';
import { SideSheet } from '@/components/ui/side-sheet';
import { Switch } from '@/components/ui/switch';
import { ApiError } from '@/lib/api';
import { COUNTRIES } from '@/lib/countries';
import { fmtDateTime } from '@/lib/utils';
import {
  createApiKey,
  deleteApiKey,
  getSendApi,
  newSecret,
  testApiKey,
  updateApiKey,
  type ApiKeyRow,
  type SendApiOverview,
} from '@/lib/send-api';
import { Callout, CopyField, FormField, inputCls, Rows, SettingsCard, SettingsPage, SettingsSkeleton } from './shared';

const STATUS: Record<string, { tone: BadgeTone; text: string }> = {
  accepted: { tone: 'neutral', text: 'Accepted' },
  sent: { tone: 'neutral', text: 'Sent' },
  delivered: { tone: 'success', text: 'Delivered' },
  read: { tone: 'success', text: 'Read' },
  failed: { tone: 'danger', text: 'Failed' },
};

const errorText = (e: unknown, fallback: string) => (e instanceof ApiError ? e.userMessage : fallback);
const countryName = (code: string) => COUNTRIES.find((c) => c.code === code)?.name ?? code;

/** Settings → Sending API: keys for the workspace's own website or app. */
export function SendApiSection() {
  const toast = useToast();
  const [data, setData] = useState<SendApiOverview | null>(null);
  const [failed, setFailed] = useState(false);
  const [editing, setEditing] = useState<ApiKeyRow | 'new' | null>(null);
  const [testing, setTesting] = useState<ApiKeyRow | null>(null);
  const [removing, setRemoving] = useState<ApiKeyRow | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    setFailed(false);
    return getSendApi()
      .then(setData)
      .catch(() => setFailed(true));
  }, []);
  useEffect(() => void load(), [load]);

  if (!data) {
    if (!failed) return <SettingsSkeleton cards={3} />;
    return (
      <SettingsPage title="Sending API">
        <Callout tone="danger" action={<Button size="sm" variant="secondary" onClick={() => void load()}>Try again</Button>}>
          Could not load your keys.
        </Callout>
      </SettingsPage>
    );
  }

  const numberText = (id: number | null) => {
    const n = id ? data.numbers.find((x) => x.id === id) : data.numbers.find((x) => x.primary);
    if (id && !n) return 'Number no longer connected';
    return n?.phone || n?.label || 'Main number';
  };
  const templateText = (k: ApiKeyRow) => {
    const names = k.templateIds.map((id) => data.templates.find((t) => t.id === id)?.name).filter(Boolean);
    return names.length ? names.join(', ') : 'No approved template';
  };

  const toggle = async (k: ApiKeyRow, enabled: boolean) => {
    try {
      await updateApiKey(k.id, { enabled });
      await load();
    } catch (e) {
      toast.error(errorText(e, 'Could not change the key'));
    }
  };
  const remove = async () => {
    if (!removing) return;
    setBusy(true);
    try {
      await deleteApiKey(removing.id);
      setRemoving(null);
      toast.success('Key deleted');
      await load();
    } catch (e) {
      toast.error(errorText(e, 'Could not delete the key'));
    } finally {
      setBusy(false);
    }
  };

  const canCreate = data.connected && data.templates.length > 0;

  return (
    <SettingsPage
      title="Sending API"
      description="Let your own website or app send WhatsApp messages from your number: one-time codes, order updates, reminders."
      actions={
        <Button onClick={() => setEditing('new')} disabled={!canCreate}>
          <Plus size={16} /> New key
        </Button>
      }
    >
      {!data.connected ? (
        <Callout tone="warn">Connect a WhatsApp number in Settings → WhatsApp first.</Callout>
      ) : (
        !data.templates.length && <Callout tone="warn">You have no approved templates. Create one, then press Sync on the Templates page.</Callout>
      )}

      <SettingsCard title="Keys" description="One key for each system that sends.">
        {data.keys.length ? (
          <Rows>
            {data.keys.map((k) => (
              <div key={k.id} data-set="row" className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <div className="min-w-[200px] flex-1">
                  <p className="text-sm font-semibold text-ink">{k.name}</p>
                  <p className="mt-0.5 break-words text-[13px] text-muted">
                    From {numberText(k.whatsappNumberId)} · {templateText(k)}
                  </p>
                  <p className="text-xs text-muted">{k.lastUsedAt ? `Last used ${fmtDateTime(k.lastUsedAt)}` : 'Not used yet'}</p>
                </div>
                <div className="flex items-center gap-2">
                  <Button size="sm" variant="secondary" onClick={() => setTesting(k)} disabled={!k.enabled}>Send a test</Button>
                  <Button size="sm" variant="secondary" onClick={() => setEditing(k)}>Edit</Button>
                  <Switch checked={k.enabled} onChange={(v) => void toggle(k, v)} label={`${k.name} on`} />
                </div>
              </div>
            ))}
          </Rows>
        ) : (
          <EmptyState icon={KeyRound} title="No keys yet" compact description="Make a key, then give its secret to your developer." />
        )}
      </SettingsCard>

      <SettingsCard
        title="Last messages"
        description="The last 50, kept for 30 days. Codes are never saved."
        action={<Button size="sm" variant="secondary" onClick={() => void load()}>Refresh</Button>}
      >
        {data.sends.length ? (
          <Rows>
            {data.sends.map((s) => (
              <div key={s.id} className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <div className="min-w-[180px] flex-1">
                  <p className="text-sm text-ink">
                    {s.phone} · {s.template}
                    {s.test && <span className="text-muted"> · test</span>}
                  </p>
                  <p className="text-xs text-muted">
                    {fmtDateTime(s.at)} · {data.keys.find((k) => k.id === s.keyId)?.name ?? 'Deleted key'}
                  </p>
                  {s.status === 'failed' && s.error && <p className="mt-0.5 break-words text-xs text-red-600">{s.error}</p>}
                </div>
                <Badge tone={STATUS[s.status]?.tone ?? 'neutral'}>{STATUS[s.status]?.text ?? s.status}</Badge>
              </div>
            ))}
          </Rows>
        ) : (
          <p className="text-sm text-muted">Nothing sent yet.</p>
        )}
      </SettingsCard>

      <DeveloperCard />

      <KeySheet
        open={editing !== null}
        row={editing === 'new' ? null : editing}
        data={data}
        onClose={() => setEditing(null)}
        onSaved={() => {
          setEditing(null);
          void load();
        }}
        onDelete={(k) => {
          setEditing(null);
          setRemoving(k);
        }}
      />
      <TestSheet row={testing} data={data} onClose={() => setTesting(null)} onSent={() => void load()} />
      <ConfirmDialog
        open={!!removing}
        title="Delete this key?"
        message={`Any system that uses "${removing?.name ?? ''}" stops sending at once.`}
        confirmLabel="Delete key"
        danger
        busy={busy}
        onConfirm={() => void remove()}
        onCancel={() => setRemoving(null)}
      />
    </SettingsPage>
  );
}

function KeySheet({
  open,
  row,
  data,
  onClose,
  onSaved,
  onDelete,
}: {
  open: boolean;
  row: ApiKeyRow | null;
  data: SendApiOverview;
  onClose: () => void;
  onSaved: () => void;
  onDelete: (k: ApiKeyRow) => void;
}) {
  const toast = useToast();
  const [name, setName] = useState('');
  const [secret, setSecret] = useState('');
  const [made, setMade] = useState(false);
  const [numberId, setNumberId] = useState<number | null>(null);
  const [templateIds, setTemplateIds] = useState<number[]>([]);
  const [countries, setCountries] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(row?.name ?? '');
    setSecret('');
    setMade(false);
    setNumberId(row ? row.whatsappNumberId : data.numbers.find((n) => n.primary)?.id ?? null);
    // A template that is gone or no longer approved can't be ticked, so it is dropped on save.
    setTemplateIds((row?.templateIds ?? []).filter((id) => data.templates.some((t) => t.id === id)));
    setCountries(row?.countries.length ? row.countries : [data.country]);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- fill the form when the sheet opens, not on every refresh
  }, [open, row]);

  const problem = !name.trim()
    ? 'Give the key a name'
    : !templateIds.length
      ? 'Pick at least one template'
      : !countries.length
        ? 'Pick at least one country'
        : (!row || secret) && secret.length < 32
          ? 'The secret needs at least 32 characters'
          : null;

  const save = async () => {
    setSaving(true);
    const input = { name: name.trim(), whatsappNumberId: numberId, templateIds, countries, ...(secret ? { secret } : {}) };
    try {
      if (row) await updateApiKey(row.id, input);
      else await createApiKey(input);
      toast.success(row ? 'Key saved' : 'Key created');
      onSaved();
    } catch (e) {
      toast.error(errorText(e, 'Could not save the key'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <SideSheet
      open={open}
      onClose={onClose}
      title={row ? 'Edit key' : 'New key'}
      footer={
        <div className="flex w-full flex-wrap items-center gap-2">
          {row && <Button variant="ghost" onClick={() => onDelete(row)}>Delete key</Button>}
          <span className="min-w-0 flex-1 text-right text-xs text-muted">{problem}</span>
          <Button onClick={() => void save()} loading={saving} disabled={!!problem}>{row ? 'Save' : 'Create key'}</Button>
        </div>
      }
    >
      <div className="flex flex-col gap-5">
        <FormField label="Name" htmlFor="key-name" hint="Which system uses it, like Website or Quiz.">
          <input id="key-name" className={inputCls} value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
        </FormField>

        <FormField label="Send from" htmlFor="key-number">
          <select id="key-number" className={inputCls} value={numberId ?? ''} onChange={(e) => setNumberId(e.target.value ? Number(e.target.value) : null)}>
            <option value="">Always the main number</option>
            {data.numbers.map((n) => (
              <option key={n.id} value={n.id}>
                {[n.phone, n.label].filter(Boolean).join(' · ') || `Number ${n.id}`}
              </option>
            ))}
            {numberId !== null && !data.numbers.some((n) => n.id === numberId) && <option value={numberId}>Number no longer connected</option>}
          </select>
        </FormField>

        <FormField label="Templates it may send" hint="For one-time codes through /otp, tick exactly one code template.">
          <div className="flex max-h-64 flex-col divide-y divide-line overflow-y-auto rounded-lg border border-line">
            {data.templates.map((t) => (
              <label key={t.id} className="flex min-h-11 cursor-pointer items-center gap-3 px-3 py-2 text-sm text-ink">
                <input
                  type="checkbox"
                  className="h-4 w-4 shrink-0 accent-brand-600"
                  checked={templateIds.includes(t.id)}
                  onChange={(e) => setTemplateIds((ids) => (e.target.checked ? [...ids, t.id] : ids.filter((x) => x !== t.id)))}
                />
                <span className="min-w-0 flex-1 break-words">{t.name}</span>
                <span className="shrink-0 text-xs text-muted">{t.isCode ? `Code · ${t.language}` : t.language}</span>
              </label>
            ))}
          </div>
        </FormField>

        <FormField label="Countries it may message" htmlFor="key-country">
          <div className="flex flex-wrap gap-2">
            {countries.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCountries((l) => l.filter((x) => x !== c))}
                aria-label={`Remove ${countryName(c)}`}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-line bg-sunken px-3 text-sm text-ink"
              >
                {countryName(c)} <span aria-hidden>×</span>
              </button>
            ))}
          </div>
          <select id="key-country" className={inputCls} value="" onChange={(e) => e.target.value && setCountries((l) => [...l, e.target.value])}>
            <option value="">Add a country</option>
            {COUNTRIES.filter((c) => !countries.includes(c.code)).map((c) => (
              <option key={c.code} value={c.code}>{c.name}</option>
            ))}
          </select>
        </FormField>

        <FormField
          label={row ? 'New secret' : 'Secret'}
          htmlFor="key-secret"
          hint={row ? 'Leave empty to keep the current one. A new secret stops the old one at once.' : 'Your developer signs each request with it. Paste your own or generate one here.'}
        >
          <div className="flex gap-2">
            <input
              id="key-secret"
              type="password"
              autoComplete="new-password"
              className={inputCls}
              value={secret}
              maxLength={256}
              onChange={(e) => {
                setSecret(e.target.value.trim());
                setMade(false);
              }}
            />
            <Button
              variant="secondary"
              className="shrink-0 whitespace-nowrap"
              onClick={() => {
                setSecret(newSecret());
                setMade(true);
              }}
            >
              Generate
            </Button>
          </div>
        </FormField>
        {made && (
          <Callout tone="warn">
            <CopyField label="Copy the secret now" value={secret} hint="It is not shown again after you save." />
          </Callout>
        )}
      </div>
    </SideSheet>
  );
}

function TestSheet({ row, data, onClose, onSent }: { row: ApiKeyRow | null; data: SendApiOverview; onClose: () => void; onSent: () => void }) {
  const toast = useToast();
  const [to, setTo] = useState('');
  const [templateId, setTemplateId] = useState<number | null>(null);
  const [vars, setVars] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const options = data.templates.filter((t) => row?.templateIds.includes(t.id));
  const tpl = options.find((t) => t.id === templateId) ?? options[0];
  const blanks = tpl && !tpl.isCode ? tpl.variables : 0;

  useEffect(() => {
    setTemplateId(null);
    setVars([]);
  }, [row]);

  const send = async () => {
    if (!row || !tpl) return;
    setBusy(true);
    try {
      const list = Array.from({ length: blanks }, (_, i) => vars[i] ?? '');
      await testApiKey(row.id, { to: to.replace(/\D/g, ''), templateId: tpl.id, ...(blanks ? { variables: list } : {}) });
      toast.success('WhatsApp accepted the message');
      onClose();
    } catch (e) {
      toast.error(errorText(e, 'Could not send the test'));
    } finally {
      setBusy(false);
      onSent();
    }
  };

  return (
    <SideSheet
      open={!!row}
      onClose={onClose}
      title="Send a test"
      subtitle={row?.name}
      footer={
        <Button onClick={() => void send()} loading={busy} disabled={!tpl || !to.trim() || Array.from({ length: blanks }).some((_, i) => !vars[i]?.trim())}>
          Send test
        </Button>
      }
    >
      <div className="flex flex-col gap-5">
        <FormField label="WhatsApp number" htmlFor="test-to" hint="With the country code, like 923001234567.">
          <input id="test-to" inputMode="tel" className={inputCls} value={to} onChange={(e) => setTo(e.target.value)} />
        </FormField>
        <FormField label="Template" htmlFor="test-template" hint={tpl?.isCode ? 'A random 6-digit code is sent. It counts toward the 5 codes in 15 minutes.' : undefined}>
          <select id="test-template" className={inputCls} value={tpl?.id ?? ''} onChange={(e) => { setTemplateId(Number(e.target.value)); setVars([]); }}>
            {options.length ? options.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.language})</option>) : <option value="">No approved template</option>}
          </select>
        </FormField>
        {Array.from({ length: blanks }, (_, i) => (
          <FormField key={i} label={`Text for {{${i + 1}}}`} htmlFor={`test-var-${i}`}>
            <input id={`test-var-${i}`} className={inputCls} value={vars[i] ?? ''} onChange={(e) => setVars((v) => { const n = [...v]; n[i] = e.target.value; return n; })} />
          </FormField>
        ))}
      </div>
    </SideSheet>
  );
}

const SAMPLE = `// Node.js, on your server (never in the browser)
const { createHmac, randomUUID } = require('crypto');

const body = JSON.stringify({
  to: '923001234567',
  template: 'order_ready',
  variables: ['Ali', '#1042'],
  id: randomUUID(),
});
const timestamp = String(Math.floor(Date.now() / 1000));
const signature = createHmac('sha256', process.env.CODESAPP_SECRET)
  .update(timestamp + '.' + body)
  .digest('hex');

const res = await fetch('ORIGIN/api/public/messages', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'X-Codentra-Timestamp': timestamp,
    'X-Codentra-Signature': signature,
  },
  body,
});
// res.status 200 = WhatsApp accepted the message`;

const ANSWERS: [string, string][] = [
  ['200', 'WhatsApp accepted the message.'],
  ['400', 'Wrong number, code or missing text.'],
  ['401', 'Wrong signature, clock more than 5 minutes off, or the same request sent twice.'],
  ['403', 'This key may not send that template, or the customer is blocked or opted out.'],
  ['429', 'Too many: 5 codes to one number in 15 minutes, or 300 messages a minute for one key.'],
  ['502', 'WhatsApp refused the message or did not answer in 12 seconds.'],
  ['503', 'Key off, number not connected, or template not approved.'],
];

function DeveloperCard() {
  const [origin, setOrigin] = useState('');
  useEffect(() => setOrigin(window.location.origin), []);
  return (
    <SettingsCard title="For your developer" description="Sign each request with the secret. Send a new timestamp and signature every time, also when you try again.">
      <CopyField label="Send any allowed template" value={`${origin}/api/public/messages`} hint="Use the same id when you try again, so the customer never gets the message twice. It also appears in the customer's chat." />
      <CopyField label="Send a one-time code" value={`${origin}/api/public/otp`} hint={'Body: {"to":"923001234567","code":"123456","id":"your-unique-id"}. Your system makes and checks the code.'} />
      <div className="flex min-w-0 flex-col gap-1.5">
        <p className="text-[13px] font-semibold text-ink">Example</p>
        <pre className="max-w-full overflow-x-auto rounded-lg border border-line bg-sunken p-3 font-mono text-xs text-ink">{SAMPLE.replace('ORIGIN', origin)}</pre>
      </div>
      <div className="flex flex-col gap-1.5">
        <p className="text-[13px] font-semibold text-ink">Answers</p>
        <dl className="grid grid-cols-[3rem_1fr] gap-y-1 text-[13px]">
          {ANSWERS.map(([code, text]) => (
            <div key={code} className="contents">
              <dt className="font-mono font-semibold text-ink">{code}</dt>
              <dd className="text-muted">{text}</dd>
            </div>
          ))}
        </dl>
      </div>
    </SettingsCard>
  );
}
