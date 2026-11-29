'use client';

import { useEffect, useMemo, useState } from 'react';
import { useToast } from '@/components/toast';
import { ApiError } from '@/lib/api';
import { Switch } from '@/components/ui/switch';
import { SaveBar } from '@/components/ui/save-bar';
import { getTicketSettings, saveTicketSettings, type TicketSettings } from '@/lib/tickets';
import { FormField, SettingRow, SettingsCard, SettingsPage, SettingsSkeleton } from './shared';

const inputCls =
  'h-10 w-24 rounded-lg border border-line bg-surface px-3 text-sm text-ink focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20';
const areaCls =
  'block w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20';

/** Settings → Tickets: customer messages, SLA hours, auto-close. */
export function TicketsSection() {
  const toast = useToast();
  const [saved, setSaved] = useState<TicketSettings | null>(null);
  const [s, setS] = useState<TicketSettings | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    getTicketSettings()
      .then((r) => {
        setSaved(r);
        setS(r);
      })
      .catch(() => toast.error('Could not load ticket settings'));
  }, [toast]);

  const dirty = useMemo(() => JSON.stringify(s) !== JSON.stringify(saved), [s, saved]);

  if (!s || !saved) return <SettingsSkeleton cards={3} />;

  const save = async () => {
    setSaving(true);
    try {
      const r = await saveTicketSettings(s);
      setSaved(r);
      setS(r);
      toast.success('Ticket settings saved');
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not save');
    } finally {
      setSaving(false);
    }
  };

  const num = (v: string) => Math.max(0, Math.round(Number(v) || 0));

  return (
    <SettingsPage
      title="Tickets"
      description="What customers are told about their ticket, and how long a ticket may stay open."
    >
      <SettingsCard title="Messages to the customer" description="Placeholders: {ticket_number}, {courier}, {tracking}, {tracking_url}, {order}. A line holding only an empty placeholder is dropped.">
        <SettingRow title="Send the ticket number when a ticket opens" description="Sent in the chat right after an agent opens a ticket. The AI tells the customer itself.">
          <Switch checked={s.ackEnabled} onChange={(v: boolean) => setS({ ...s, ackEnabled: v })} label="Send ticket number" />
        </SettingRow>
        <FormField label="Ticket opened" htmlFor="tk-ack">
          <textarea id="tk-ack" rows={3} value={s.ackText} onChange={(e) => setS({ ...s, ackText: e.target.value })} className={areaCls} />
        </FormField>
        <FormField label="Replacement booked (wrong / damaged item — deliver new, collect old)" htmlFor="tk-repl">
          <textarea id="tk-repl" rows={5} value={s.replacementText} onChange={(e) => setS({ ...s, replacementText: e.target.value })} className={areaCls} />
        </FormField>
        <FormField label="Re-ship booked (missing item — delivery only)" htmlFor="tk-resend">
          <textarea id="tk-resend" rows={5} value={s.resendText} onChange={(e) => setS({ ...s, resendText: e.target.value })} className={areaCls} />
        </FormField>
      </SettingsCard>

      <SettingsCard title="Response time (SLA)" description="An open ticket older than this shows red as overdue on the Tickets list, the ticket and the dashboard.">
        <SettingRow title="Normal priority" description="Hours">
          <input type="number" min={1} max={720} aria-label="Normal priority SLA hours" value={s.slaHours.normal} onChange={(e) => setS({ ...s, slaHours: { ...s.slaHours, normal: num(e.target.value) } })} className={inputCls} />
        </SettingRow>
        <SettingRow title="High priority" description="Hours">
          <input type="number" min={1} max={720} aria-label="High priority SLA hours" value={s.slaHours.high} onChange={(e) => setS({ ...s, slaHours: { ...s.slaHours, high: num(e.target.value) } })} className={inputCls} />
        </SettingRow>
      </SettingsCard>

      <SettingsCard title="Auto-close">
        <SettingRow
          title="Close tickets waiting on the customer"
          description="A ticket in “Awaiting customer” with no reply for this many days is resolved with outcome “No action needed”. 0 = never."
        >
          <input type="number" min={0} max={90} aria-label="Auto-close days" value={s.autoCloseDays} onChange={(e) => setS({ ...s, autoCloseDays: num(e.target.value) })} className={inputCls} />
        </SettingRow>
      </SettingsCard>

      <SaveBar dirty={dirty} saving={saving} onSave={save} onDiscard={() => setS(saved)} />
    </SettingsPage>
  );
}
