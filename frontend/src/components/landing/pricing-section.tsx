'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Check, ArrowRight } from 'lucide-react';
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

  const cols =
    plans && plans.length >= 4
      ? 'lg:grid-cols-4'
      : plans && plans.length === 3
        ? 'lg:grid-cols-3'
        : 'lg:grid-cols-2 max-w-3xl';

  return (
    <section id="pricing" aria-labelledby="pricing-title" className="scroll-mt-20 mx-auto max-w-6xl px-4 py-16 sm:px-6">
      <div className="mx-auto max-w-2xl text-center">
        <h2 id="pricing-title" className="text-3xl font-bold tracking-tight text-gray-900 sm:text-4xl">
          Plans
        </h2>
        <p className="mt-3 text-gray-600">
          Prices are per workspace. You can move to another plan later from Billing.
        </p>
      </div>

      {plans === null ? (
        <div className="mx-auto mt-12 grid max-w-5xl gap-6 sm:grid-cols-2 lg:grid-cols-3" aria-busy="true">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-96 animate-pulse rounded-2xl border border-gray-200 bg-gray-50" />
          ))}
        </div>
      ) : plans.length === 0 ? (
        <div className="mx-auto mt-10 max-w-xl rounded-2xl border border-gray-200 bg-gray-50 p-8 text-center">
          <p className="text-gray-700">Plans are set up per business. Tell us about yours and we&apos;ll send a price.</p>
          <a href={contactHref} className="mt-4 inline-flex min-h-[44px] items-center rounded-xl bg-gray-900 px-5 font-semibold text-white hover:bg-black">
            Ask for pricing
          </a>
        </div>
      ) : (
        <div className={`mx-auto mt-12 grid gap-6 sm:grid-cols-2 ${cols}`}>
          {plans.map((p) => (
            <div
              key={p.id}
              className={`relative flex flex-col rounded-2xl border bg-white p-6 shadow-sm transition hover:shadow-md ${
                p.is_highlighted ? 'border-green-600 ring-2 ring-green-600/20' : 'border-gray-200'
              }`}
            >
              {p.is_highlighted && (
                <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-green-700 px-3 py-1 text-xs font-semibold text-white shadow">
                  Most picked
                </span>
              )}
              <h3 className="text-lg font-semibold text-gray-900">{p.plan_name}</h3>
              {p.tagline && <p className="mt-1 text-sm text-gray-600">{p.tagline}</p>}

              <div className="mt-5 flex items-baseline gap-1.5">
                <span className="text-4xl font-extrabold tracking-tight text-gray-900">
                  {formatMoney(p.monthly_price, p.currency)}
                </span>
                <span className="text-gray-600">{perPeriod(p.billing_period)}</span>
              </div>
              <p className="mt-1 text-sm text-gray-600">
                {p.setup_fee > 0 ? `+ ${formatMoney(p.setup_fee, p.currency)} one-time setup` : 'No setup fee'}
              </p>

              <ul className="mt-6 space-y-3">
                {bullets(p).map((f) => (
                  <li key={f} className="flex items-start gap-2.5 text-sm text-gray-700">
                    <Check size={18} className="mt-0.5 shrink-0 text-green-600" aria-hidden />
                    <span>{f}</span>
                  </li>
                ))}
              </ul>

              <Link
                href={`/register?plan=${p.id}`}
                className={`mt-8 inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl px-5 text-sm font-semibold transition ${
                  p.is_highlighted
                    ? 'bg-green-700 text-white hover:bg-green-800'
                    : 'border border-gray-300 text-gray-800 hover:bg-gray-50'
                }`}
              >
                {p.cta_label?.trim() || `Choose ${p.plan_name}`}
                <ArrowRight size={16} aria-hidden />
              </Link>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
