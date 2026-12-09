import type { Metadata } from 'next';
import Link from 'next/link';
import {
  Inbox,
  Bot,
  ClipboardCheck,
  Truck,
  Boxes,
  TrendingUp,
  LifeBuoy,
  Users,
  ShieldCheck,
  MessagesSquare,
  Building2,
  Clock,
  Handshake,
  Link2,
  LayoutDashboard,
  Wallet,
} from 'lucide-react';
import { CodesAppLogo } from '@/components/brand/codesapp-logo';
import { BrandMark, CourierLogo, type CourierBrand, type MarkBrand } from '@/components/icons/brand-logo';
import FeatureSlider from '@/components/landing/feature-slider';
import PricingSection, { type PublicPlan } from '@/components/landing/pricing-section';
import { HeroCta, NavCta } from '@/components/landing/landing-cta';
import { FaqJsonLd, PublicAnalytics } from '@/components/analytics/public-analytics';

// Rendered per request: prices come live from Super-admin → Plans and must be
// in the HTML (search engines + no layout jump). Never baked at build time.
export const dynamic = 'force-dynamic';

const TITLE = 'CodesApp — WhatsApp CRM for online stores';
const DESCRIPTION =
  'One inbox for WhatsApp, Messenger and Instagram, joined to your Shopify orders, couriers, stock and ads. Confirm, book and answer customers without switching tabs.';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: '/' },
  openGraph: { title: TITLE, description: DESCRIPTION, url: '/', type: 'website', siteName: 'CodesApp' },
  twitter: { card: 'summary_large_image', title: TITLE, description: DESCRIPTION },
};

/** Server-side read of the public pricing API (same process). Fails soft → the cards load in the browser. */
async function loadPlans(): Promise<PublicPlan[] | null> {
  const base = process.env.INTERNAL_API_URL || `http://127.0.0.1:${process.env.PORT || 3001}`;
  try {
    const res = await fetch(`${base}/api/public/pricing`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(2500),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { data?: PublicPlan[] };
    return Array.isArray(body.data) ? body.data : null;
  } catch {
    return null;
  }
}

/** Sales contact: WhatsApp when SALES_WHATSAPP (digits) is set on the server, else email. */
function contactHref(): string {
  const wa = (process.env.SALES_WHATSAPP || '').replace(/\D/g, '');
  if (wa) {
    return `https://wa.me/${wa}?text=${encodeURIComponent('Hi, I would like to see CodesApp for my store.')}`;
  }
  return 'mailto:admin@codentra.pk?subject=CodesApp%20demo';
}

const FEATURES = [
  { icon: Inbox, title: 'Shared inbox', desc: 'WhatsApp, Messenger and Instagram in one list, with assignment, pins, notes, quick replies and voice notes.' },
  { icon: Bot, title: 'AI agent', desc: 'Answers from your own products and policies, builds the cart and hands the chat to a person when it should.' },
  { icon: ClipboardCheck, title: 'Order confirmation', desc: 'A template asks the customer to confirm; the reply tags the Shopify order. Agents create orders right from the chat.' },
  { icon: Truck, title: 'Couriers', desc: 'Book TCS, Leopards, M&P, PostEx, Trax, Rocket and RapidXpk. Labels, loadsheets, tracking, returns and COD statements.' },
  { icon: Boxes, title: 'Inventory', desc: 'One stock count across all your stores, purchase orders, stock counts and a scan-to-pack station.' },
  { icon: TrendingUp, title: 'Growth', desc: 'Meta, Google and TikTok spend set against delivered sales — by campaign, ad and creative.' },
  { icon: LifeBuoy, title: 'Tickets', desc: 'Missing items and exchanges with replacement parcels, response-time targets and a report.' },
  { icon: Users, title: 'Team', desc: 'Team chat, attendance, payroll and commissions based on the work each person actually did.' },
];

const MARKS: { brand: MarkBrand; label: string }[] = [
  { brand: 'whatsapp', label: 'WhatsApp' },
  { brand: 'messenger', label: 'Messenger' },
  { brand: 'instagram', label: 'Instagram' },
  { brand: 'shopify', label: 'Shopify' },
  { brand: 'woocommerce', label: 'WooCommerce' },
  { brand: 'meta', label: 'Meta Ads' },
];
const COURIERS: CourierBrand[] = ['tcs', 'leopards', 'mnp', 'postex', 'trax', 'rocket', 'rapidxpk'];

const PARTNER_STEPS = [
  { icon: Handshake, title: 'Apply', desc: 'Tell us about your agency. We review it, usually within one working day, and agree your commission.' },
  { icon: Link2, title: 'Share your link', desc: 'Clients sign up with your own link and land in your partner portal straight away.' },
  { icon: LayoutDashboard, title: 'Manage every client', desc: 'See each client’s status, usage and invoices, and open their workspace to set things up for them.' },
  { icon: Wallet, title: 'Earn on every invoice', desc: 'A share of every invoice your clients pay, for as long as they stay on CodesApp.' },
];

const FAQ: { q: string; a: string }[] = [
  {
    q: 'How fast is my workspace ready?',
    a: 'Sign up and confirm your email. Our team then reviews the workspace, usually within one working day, and emails you as soon as it is switched on.',
  },
  {
    q: 'Do I need the WhatsApp Business API?',
    a: 'Yes. CodesApp uses the official Meta WhatsApp Cloud API with your own number. The setup guide walks you through connecting it, and our team can do it with you.',
  },
  {
    q: 'I run an agency. Can I bring my clients to CodesApp?',
    a: 'Yes. Apply to the partner program. Once approved you get your own signup link and a partner portal that lists only your clients, with their status, usage and invoices, and you earn a commission on every invoice they pay. Your clients still sign up and pay CodesApp directly, and can switch off your access to their workspace at any time.',
  },
  {
    q: 'Which stores and couriers work with it?',
    a: 'Shopify and WooCommerce stores, and the couriers TCS, Leopards, M&P, PostEx, Trax, Rocket and RapidXpk.',
  },
  {
    q: 'What currency am I billed in?',
    a: 'Each plan shows its own currency. AI usage, if your plan includes it, is added to the next invoice in that same currency.',
  },
  {
    q: 'Can I change plan later?',
    a: 'Yes. Ask for a new plan from Billing inside the app. Once our team approves it, the new limits and modules switch on straight away.',
  },
  {
    q: 'How is my data protected?',
    a: 'Each workspace is kept separate, and your Meta and Shopify keys are encrypted. See the Privacy policy for what we store and how to delete it.',
  },
];

const VALUES = [
  { icon: MessagesSquare, title: 'Official Meta API', desc: 'Real WhatsApp Cloud API delivery and webhooks. No unofficial workarounds that get numbers banned.' },
  { icon: Clock, title: 'Knows the 24-hour window', desc: 'The composer switches to approved templates when the customer service window closes, so sends don’t fail.' },
  { icon: ShieldCheck, title: 'Separate and encrypted', desc: 'Every workspace is isolated; access keys are stored encrypted (AES-256-GCM).' },
  { icon: Building2, title: 'Built in Pakistan', desc: 'Made by Codentra for stores that sell on WhatsApp and ship cash on delivery.' },
];

export default async function LandingPage() {
  const [plans, contact] = [await loadPlans(), contactHref()];
  const appUrl = (process.env.APP_URL || 'https://apps.codentra.pk').replace(/\/$/, '');
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        name: 'Codentra',
        legalName: 'Code Enterprise',
        url: 'https://codentra.pk',
        logo: `${appUrl}/logo/codesapp-mark.svg`,
      },
      {
        '@type': 'SoftwareApplication',
        name: 'CodesApp',
        applicationCategory: 'BusinessApplication',
        operatingSystem: 'Web',
        url: appUrl,
        description: DESCRIPTION,
        ...(plans && plans.length
          ? {
              offers: plans.map((p) => ({
                '@type': 'Offer',
                name: p.plan_name,
                price: String(p.monthly_price),
                priceCurrency: p.currency,
              })),
            }
          : {}),
      },
    ],
  };

  return (
    <div className="min-h-screen bg-white text-gray-900">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-white focus:px-3 focus:py-2 focus:shadow">
        Skip to content
      </a>

      <header className="sticky top-0 z-30 border-b border-gray-100 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3 sm:px-6">
          <Link href="/" aria-label="CodesApp home">
            <CodesAppLogo size={32} />
          </Link>
          <nav aria-label="Sections" className="order-3 flex w-full flex-wrap gap-x-5 gap-y-1 text-sm font-semibold text-gray-600 sm:order-none sm:w-auto sm:flex-1">
            <a href="#features" className="hover:text-gray-900">Features</a>
            <a href="#pricing" className="hover:text-gray-900">Pricing</a>
            <a href="#partners" className="hover:text-gray-900">Partners</a>
            <a href="#faq" className="hover:text-gray-900">FAQ</a>
            <a href="#contact" className="hover:text-gray-900">Contact</a>
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <NavCta />
          </div>
        </div>
      </header>

      <main id="main">
        <FaqJsonLd items={FAQ} />
        <PublicAnalytics />
        <section className="bg-[#0E1A2B] text-white">
          <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 py-16 sm:px-6 sm:py-20 lg:grid-cols-2">
            <div className="flex flex-col gap-6">
              <h1 className="text-4xl font-extrabold leading-[1.05] tracking-tight sm:text-5xl" style={{ textWrap: 'balance' }}>
                Sell, ship and support from one WhatsApp inbox
              </h1>
              <p className="max-w-xl text-lg leading-relaxed text-slate-300">{DESCRIPTION}</p>
              <HeroCta contactHref={contact} />
              <p className="text-sm text-slate-400">Every new workspace is reviewed by our team, usually within one working day.</p>
            </div>
            <div className="min-w-0">
              <FeatureSlider />
            </div>
          </div>
        </section>

        <section aria-label="Works with" className="border-b border-gray-100">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-4 px-4 py-6 sm:px-6">
            <span className="text-sm font-semibold text-gray-500">Works with</span>
            {MARKS.map((m) => (
              <span key={m.brand} className="inline-flex items-center gap-2 text-sm font-semibold text-gray-700">
                <BrandMark brand={m.brand} size="sm" />
                {m.label}
              </span>
            ))}
            {COURIERS.map((c) => (
              <CourierLogo key={c} courier={c} />
            ))}
          </div>
        </section>

        <section id="features" aria-labelledby="features-title" className="scroll-mt-20 bg-gray-50">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
            <h2 id="features-title" className="max-w-2xl text-3xl font-bold tracking-tight sm:text-4xl">
              One workspace from first message to delivered parcel
            </h2>
            <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {FEATURES.map((f) => (
                <div key={f.title} className="rounded-2xl border border-gray-200 bg-white p-5">
                  <f.icon size={26} className="text-green-700" aria-hidden />
                  <h3 className="mt-3 text-lg font-bold">{f.title}</h3>
                  <p className="mt-1.5 text-[15px] leading-relaxed text-gray-600">{f.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <PricingSection initial={plans} contactHref={contact} />

        <section aria-labelledby="why-title" className="border-t border-gray-100">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
            <h2 id="why-title" className="text-2xl font-bold tracking-tight sm:text-3xl">Why teams pick CodesApp</h2>
            <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {VALUES.map((v) => (
                <div key={v.title}>
                  <v.icon size={24} className="text-green-700" aria-hidden />
                  <h3 className="mt-2 font-bold">{v.title}</h3>
                  <p className="mt-1 text-[15px] leading-relaxed text-gray-600">{v.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="partners" aria-labelledby="partners-title" className="scroll-mt-20 border-t border-gray-100">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
            <div className="overflow-hidden rounded-3xl border border-green-100 bg-gradient-to-br from-green-50 via-white to-cyan-50">
              <div className="grid gap-10 p-6 sm:p-10 lg:grid-cols-[1fr_1.4fr] lg:items-center">
                <div>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-xs font-bold uppercase tracking-wide text-green-800 ring-1 ring-green-200">
                    <Handshake size={14} aria-hidden /> Partner program
                  </span>
                  <h2 id="partners-title" className="mt-4 text-3xl font-bold tracking-tight sm:text-4xl" style={{ textWrap: 'balance' }}>
                    Run CodesApp for your clients
                  </h2>
                  <p className="mt-3 text-lg leading-relaxed text-gray-600">
                    For agencies that set up WhatsApp, stores and order handling for online sellers. Bring your clients, manage them from one portal and earn on every invoice they pay.
                  </p>
                  <div className="mt-6 flex flex-wrap gap-3">
                    <Link href="/partner/apply" className="inline-flex min-h-[48px] items-center rounded-xl bg-green-600 px-6 font-bold text-white hover:bg-green-700">
                      Apply to become a partner
                    </Link>
                    <Link href="/partner/login" className="inline-flex min-h-[48px] items-center rounded-xl border border-gray-300 bg-white px-6 font-semibold text-gray-800 hover:bg-gray-50">
                      Partner sign in
                    </Link>
                  </div>
                  <p className="mt-3 text-sm text-gray-500">Your clients sign up and pay CodesApp directly. You never handle their billing.</p>
                </div>
                <ol className="grid gap-4 sm:grid-cols-2">
                  {PARTNER_STEPS.map((p, i) => (
                    <li key={p.title} className="rounded-2xl border border-gray-200 bg-white p-5">
                      <div className="flex items-center gap-3">
                        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-green-50 text-green-700">
                          <p.icon size={20} aria-hidden />
                        </span>
                        <span className="text-xs font-bold uppercase tracking-wide text-gray-400">Step {i + 1}</span>
                      </div>
                      <h3 className="mt-3 text-lg font-bold">{p.title}</h3>
                      <p className="mt-1 text-[15px] leading-relaxed text-gray-600">{p.desc}</p>
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          </div>
        </section>

        <section id="faq" aria-labelledby="faq-title" className="scroll-mt-20 bg-gray-50">
          <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
            <h2 id="faq-title" className="text-3xl font-bold tracking-tight sm:text-4xl">Questions</h2>
            <div className="mt-8 space-y-3">
              {FAQ.map((f, i) => (
                <details key={f.q} className="group rounded-xl border border-gray-200 bg-white" open={i === 0}>
                  <summary className="flex min-h-[56px] cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 text-[17px] font-semibold">
                    {f.q}
                    <span aria-hidden className="text-xl text-gray-500 group-open:rotate-45 transition-transform">+</span>
                  </summary>
                  <p className="px-5 pb-5 text-[16px] leading-relaxed text-gray-600">{f.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section id="contact" aria-labelledby="contact-title" className="scroll-mt-20 bg-[#0E1A2B] text-white">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-6 px-4 py-14 sm:px-6">
            <div className="max-w-2xl">
              <h2 id="contact-title" className="text-3xl font-bold tracking-tight">See it with your own store</h2>
              <p className="mt-2 text-lg text-slate-300">Message our team for a short walkthrough with your products and couriers.</p>
            </div>
            <div className="flex flex-wrap gap-3">
              <a href={contact} className="inline-flex min-h-[48px] items-center rounded-xl bg-green-500 px-6 font-bold text-[#06281A] hover:bg-green-400">
                Talk to our team
              </a>
              <Link href="/register" className="inline-flex min-h-[48px] items-center rounded-xl border border-white/25 px-6 font-semibold hover:bg-white/10">
                Request access
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="bg-[#0A1422] text-sm text-slate-400">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-8 gap-y-3 px-4 py-8 sm:px-6">
          <span>© {new Date().getFullYear()} Code Enterprise · CodesApp is a Codentra product</span>
          <nav aria-label="Legal" className="flex flex-wrap gap-x-5 gap-y-2">
            <Link href="/partner/apply" className="hover:text-white">Partner program</Link>
            <Link href="/privacy" className="hover:text-white">Privacy</Link>
            <Link href="/terms" className="hover:text-white">Terms</Link>
            <Link href="/data-deletion" className="hover:text-white">Data deletion</Link>
            <a href="mailto:admin@codentra.pk" className="hover:text-white">admin@codentra.pk</a>
            <a href="https://codentra.pk" target="_blank" rel="noopener noreferrer" className="hover:text-white">codentra.pk</a>
          </nav>
        </div>
      </footer>
    </div>
  );
}
