'use client';

import { useEffect, useMemo, useState } from 'react';
import { Loader2, X } from 'lucide-react';
import { Modal } from '@/components/ui/modal';
import type { useToast } from '@/components/toast';
import { ApiError } from '@/lib/api';
import { COUNTRIES } from '@/lib/countries';
import { PrCampaign, listPrTeam, updateCampaign } from '@/lib/pr';

/**
 * Who can apply to a campaign: countries (WhatsApp number must be from one of
 * them), strict location, minimum followers, a cap on confirmed applications,
 * a closing date and the PR person creator chats go to.
 */
export function CampaignRulesModal({
  campaign,
  toast,
  onClose,
  onSaved,
}: {
  campaign: PrCampaign;
  toast: ReturnType<typeof useToast>;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [countries, setCountries] = useState<string[]>(campaign.allowed_countries ?? []);
  const [pick, setPick] = useState('');
  const [strict, setStrict] = useState(!!campaign.strict_location);
  const [minFollowers, setMinFollowers] = useState(campaign.min_followers ? String(campaign.min_followers) : '');
  const [maxSubs, setMaxSubs] = useState(campaign.max_submissions ? String(campaign.max_submissions) : '');
  const [closesAt, setClosesAt] = useState(campaign.closes_at ? campaign.closes_at.slice(0, 10) : '');
  const [assignee, setAssignee] = useState(campaign.assign_user_id ? String(campaign.assign_user_id) : '');
  const [active, setActive] = useState(campaign.active);
  const [team, setTeam] = useState<{ id: number; name: string; role: string }[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    listPrTeam().then(setTeam).catch(() => undefined);
  }, []);

  const nameOf = useMemo(() => new Map(COUNTRIES.map((c) => [c.code, c.name])), []);

  const save = async () => {
    setBusy(true);
    try {
      await updateCampaign(campaign.id, {
        active,
        allowedCountries: countries,
        strictLocation: strict,
        minFollowers: minFollowers ? Math.max(0, parseInt(minFollowers, 10) || 0) : null,
        maxSubmissions: maxSubs ? Math.max(0, parseInt(maxSubs, 10) || 0) : null,
        // End of the chosen day.
        closesAt: closesAt ? new Date(`${closesAt}T23:59:59`).toISOString() : null,
        assignUserId: assignee ? Number(assignee) : null,
      });
      toast.success('Campaign rules saved');
      onSaved();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Failed to save');
    } finally {
      setBusy(false);
    }
  };

  const field = 'mt-1 w-full border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white';

  return (
    <Modal
      open
      onClose={onClose}
      title={`Who can apply · ${campaign.name}`}
      footer={
        <>
          <button
            onClick={onClose}
            disabled={busy}
            className="px-4 py-2 text-sm rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            onClick={save}
            disabled={busy}
            data-nkg="go"
            className="px-4 py-2 text-sm rounded-lg bg-pink-600 text-white font-medium hover:bg-pink-700 disabled:opacity-50 flex items-center gap-1.5"
          >
            {busy && <Loader2 size={16} className="animate-spin" />}
            Save
          </button>
        </>
      }
    >
      <div data-nkg="form" className="space-y-4 p-4 text-sm">
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
          <span>Form is open (link works)</span>
        </label>

        <div>
          <span className="text-xs font-medium text-gray-600">Countries</span>
          <p className="text-xs text-gray-400">
            The creator&apos;s WhatsApp number must be from one of these. Empty = your own country only.
          </p>
          <div className="flex flex-wrap gap-1.5 mt-2">
            {countries.map((c) => (
              <span key={c} className="inline-flex items-center gap-1 rounded-full bg-pink-50 text-pink-700 px-2 py-0.5 text-xs">
                {nameOf.get(c) ?? c}
                <button
                  onClick={() => setCountries((l) => l.filter((x) => x !== c))}
                  aria-label={`Remove ${c}`}
                  data-no-press
                >
                  <X size={12} />
                </button>
              </span>
            ))}
          </div>
          <select
            value={pick}
            onChange={(e) => {
              const v = e.target.value;
              if (v && !countries.includes(v)) setCountries((l) => [...l, v]);
              setPick('');
            }}
            className={field}
          >
            <option value="">Add a country…</option>
            {COUNTRIES.filter((c) => !countries.includes(c.code)).map((c) => (
              <option key={c.code} value={c.code}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <label className="flex items-start gap-2">
          <input type="checkbox" className="mt-0.5" checked={strict} onChange={(e) => setStrict(e.target.checked)} />
          <span>
            Also block people browsing from other countries
            <span className="block text-xs text-gray-400">
              Off = they can apply but get an &quot;Outside area&quot; warning. People on a VPN may be blocked when on.
            </span>
          </span>
        </label>

        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="text-xs font-medium text-gray-600">Minimum followers</span>
            <input
              inputMode="numeric"
              value={minFollowers}
              onChange={(e) => setMinFollowers(e.target.value.replace(/\D/g, ''))}
              placeholder="e.g. 5000"
              className={field}
            />
            <span className="text-xs text-gray-400">Below = warning, not blocked.</span>
          </label>
          <label className="block">
            <span className="text-xs font-medium text-gray-600">Stop after (confirmed)</span>
            <input
              inputMode="numeric"
              value={maxSubs}
              onChange={(e) => setMaxSubs(e.target.value.replace(/\D/g, ''))}
              placeholder="No limit"
              className={field}
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-gray-600">Closes on</span>
            <input type="date" value={closesAt} onChange={(e) => setClosesAt(e.target.value)} className={field} />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-gray-600">Creator chats go to</span>
            <select value={assignee} onChange={(e) => setAssignee(e.target.value)} className={field}>
              <option value="">Least busy PR person</option>
              {team.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>
    </Modal>
  );
}
