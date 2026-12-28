'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Check } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { formatMoney, perPeriod } from '@/lib/money';

/** GET /api/public/pricing row (backend PublicService.getPricing). */
export interface PublicPlan {
  id: number;
  plan_name: string;
  tagline: string | null;
  currency: string;
  billing_period: string;
  monthly_price: number;
  setup_fee: number;
  is_highlighted: boolean;
  cta_label: string | null;
  features: string[];
  is_default?: boolean;
  limits?: { contacts: number; templates: number; users: number; stores: number; numbers: number };
  included?: string[];
}

function limitLine(n: number, one: string, many: string): string {
  if (!n || n <= 0) return `Unlimited ${many}`;
  return `${n.toLocaleString()} ${n === 1 ? one : many}`;
}

/** The bullet list = real limits + included features/modules + extra lines. */
function bullets(p: PublicPlan): string[] {
  const out: string[] = [];
  if (p.limits) {
    out.push(limitLine(p.limits.contacts, 'contact', 'contacts'));
    out.push(limitLine(p.limits.users, 'team member', 'team members'));
    if (p.limits.stores > 1 || p.limits.numbers > 1) {
      out.push(`${limitLine(p.limits.stores, 'store', 'stores')} · ${limitLine(p.limits.numbers, 'WhatsApp number', 'WhatsApp numbers')}`);
    }
  }
  for (const f of [...(p.included ?? []), ...(p.features ?? [])]) {
    if (f && !out.includes(f)) out.push(f);
  }
  return out;
}

/**
 * Pricing cards. The landing page passes `initial` (fetched on the server, so
 * prices are in the HTML search engines read); without it the cards load in
 * the browser. Plan buttons carry `?plan=<id>` into signup.
 */
export default function PricingSection({
  initial,
  contactHref,
}: {
  initial?: PublicPlan[] | null;
  contactHref: string;
}) {
  const [plans, setPlans] = useState<PublicPlan[] | null>(initial ?? null);

  useEffect(() => {
    if (initial) return;
    apiFetch<PublicPlan[]>('/public/pricing')
      .then((d) => setPlans(Array.isArray(d) ? d : []))
      .catch(() => setPlans([]));
  }, [initial]);

  return (
    <section id="pricing" aria-labelledby="pricing-title" className="ou-sec">
      <div className="ou-w">
        <div className="ou-say">
          <h2 id="pricing-title">Plans</h2>
          <p>Prices are per workspace. You can move to another plan later from Billing.</p>
        </div>
        {plans === null ? (
          <div className="ou-plans" aria-busy="true">{[0, 1, 2].map((i) => <div key={i} className="ou-plan" style={{ minHeight: 380 }} />)}</div>
        ) : plans.length === 0 ? (
          <div className="ou-card" style={{ marginTop: 22, maxWidth: 560 }}>
            <p style={{ marginBottom: 14 }}>Plans are set up per business. Tell us about yours and we&apos;ll send a price.</p>
            <a href={contactHref} className="ou-btn ink">Ask for pricing</a>
          </div>
        ) : (
          <div className="ou-plans">
            {plans.map((p) => {
              const all = bullets(p);
              const lead = all.length > 8 ? all.slice(0, 6) : all;
              const rest = all.slice(lead.length);
              const li = (f: string) => <li key={f}><Check size={19} strokeWidth={3} aria-hidden="true" /><span>{f}</span></li>;
              return (
                <div key={p.id} className={`ou-plan ${p.is_highlighted ? 'top' : ''}`}>
                  <h3>{p.plan_name}{p.is_highlighted ? <span className="ou-tag">Most picked</span> : null}</h3>
                  {p.tagline ? <p className="ou-mut" style={{ marginTop: 3 }}>{p.tagline}</p> : null}
                  <div className="ou-price"><b className="ou-code">{formatMoney(p.monthly_price, p.currency)}</b><span className="ou-mut">{perPeriod(p.billing_period)}</span></div>
                  <p className="ou-sm ou-mut" style={{ marginTop: 4 }}>{p.setup_fee > 0 ? `+ ${formatMoney(p.setup_fee, p.currency)} one-time setup` : 'No setup fee'}</p>
                  <ul>{lead.map(li)}</ul>
                  {rest.length ? <details><summary>{rest.length} more in this plan</summary><ul>{rest.map(li)}</ul></details> : null}
                  <Link href={`/register?plan=${p.id}`} className={`ou-btn ${p.is_highlighted ? 'ink' : ''}`}>{p.cta_label?.trim() || `Choose ${p.plan_name.charAt(0).toUpperCase()}${p.plan_name.slice(1)}`}</Link>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
