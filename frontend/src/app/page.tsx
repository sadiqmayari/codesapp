import type { Metadata } from 'next';
import Link from 'next/link';
import { Check } from 'lucide-react';
import { BrandMark, CourierLogo, type CourierBrand, type MarkBrand } from '@/components/icons/brand-logo';
import PricingSection, { type PublicPlan } from '@/components/landing/pricing-section';
import { HeroCta, NavCta, PinnedCta } from '@/components/landing/landing-cta';
import { OuFaq, OuFoot, OuLogo } from '@/components/outside/frame';
import { ChatSample, SlipsSample } from '@/components/outside/samples';
import { Journey } from '@/components/outside/stage';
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

const MORE: Array<[string, string]> = [
  ['Stock', 'One stock count across all your stores, purchase orders, stock counts and a scan-to-pack station.'],
  ['Returns', 'Scan what came back. The stock goes up and the order is closed.'],
  ['Tickets', 'Missing items and exchanges with replacement parcels, response-time targets and a report.'],
  ['Ads', 'Meta, Google and TikTok spend set against delivered sales, by campaign, ad and creative.'],
  ['Broadcasts', 'Message a group of customers with an approved WhatsApp template.'],
  ['Profit', 'Sales, returns, couriers, ads and pay, month by month.'],
];

const MARKS: { brand: MarkBrand; label: string }[] = [
  { brand: 'whatsapp', label: 'WhatsApp' },
  { brand: 'messenger', label: 'Messenger' },
  { brand: 'instagram', label: 'Instagram' },
  { brand: 'shopify', label: 'Shopify' },
  { brand: 'woocommerce', label: 'WooCommerce' },
  { brand: 'meta', label: 'Meta Ads' },
];
const COURIERS: CourierBrand[] = ['tcs', 'leopards', 'mnp', 'postex', 'trax', 'rocket', 'rapidxpk', 'dex'];

const PARTNER_STEPS: Array<[string, string]> = [
  ['Apply', 'Tell us about your agency. We review it, usually within one working day, and agree your commission.'],
  ['Share your link', 'Clients sign up with your own link and land in your partner portal straight away.'],
  ['Manage every client', 'See each client’s status, usage and invoices, and open their workspace to set things up for them.'],
  ['Earn on every invoice', 'A share of every invoice your clients pay, for as long as they stay on CodesApp.'],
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
    a: 'Shopify and WooCommerce stores, and the couriers TCS, Leopards, M&P, PostEx, Trax, Rocket, RapidXpk and DEX.',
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

const VALUES: Array<[string, string]> = [
  ['Official Meta API', 'Real WhatsApp Cloud API delivery and webhooks. No unofficial workarounds that get numbers banned.'],
  ['The 24-hour rule, handled', 'WhatsApp lets you write freely for 24 hours after a customer’s message. The app shows the time left and switches to approved templates after it.'],
  ['Separate and encrypted', 'Every workspace is isolated, and access keys are stored encrypted (AES-256-GCM).'],
  ['Built in Pakistan', 'Made by Codentra for stores that sell on WhatsApp and ship cash on delivery.'],
];

const LINES: Array<[string, string, number, number]> = [['1018', 'Lahore', 3700, 3700], ['1021', 'Faisalabad', 5140, 5140], ['1024', 'Rawalpindi', 4300, 3100], ['1026', 'Multan', 2700, 2700]];
const TEAM: Array<[string, string, string, string]> = [['Sana', 'Sales, 214 orders this month', '9:02', ''], ['Usman', 'Packing, 42 parcels today', '9:10', ''], ['Nida', 'Sales, 181 orders this month', '9:48', 'late']];
const rs = (n: number) => `Rs ${n.toLocaleString('en-US')}`;

/** Text on one side, a piece of the app on the other. */
function Part({ title, text, children, flip }: { title: string; text: string; children: React.ReactNode; flip?: boolean }) {
  return <section className="ou-sec"><div className={`ou-w ou-part ${flip ? 'flip' : ''}`}><div className="ou-say"><h2>{title}</h2><p>{text}</p></div><div className="ou-live">{children}</div></div></section>;
}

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
    <div className="ou">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <a href="#main" className="ou-skip">Skip to content</a>

      <header className="ou-top night">
        <OuLogo />
        <nav aria-label="Sections">
          <a href="#features">Features</a>
          <a href="#pricing">Pricing</a>
          <a href="#partners">Partners</a>
          <a href="#faq">Questions</a>
          <a href="https://track.codentra.pk/">Track a parcel</a>
        </nav>
        <span className="ou-grow" />
        <NavCta />
      </header>

      <main id="main">
        <FaqJsonLd items={FAQ} />
        <PublicAnalytics />
        <Journey
          intro={
            <>
              <h1>From a WhatsApp message to cash in the bank</h1>
              <p>CodesApp is the WhatsApp CRM and order desk for online stores in Pakistan. One inbox, joined to your store, couriers, stock and ads. Follow one order.</p>
              <HeroCta contactHref={contact} />
            </>
          }
        />

        <section aria-label="Works with" className="ou-works"><div className="ou-w">
          <p>Works with what you already use</p>
          <div>{MARKS.map((m) => <span key={m.brand}><BrandMark brand={m.brand} size="sm" />{m.label}</span>)}</div>
          <div>{COURIERS.map((c) => <CourierLogo key={c} courier={c} />)}</div>
        </div></section>

        <div id="features">
          <Part title="One list for every message" text="WhatsApp, Messenger and Instagram together, with the customer’s orders beside the chat, notes, quick replies and voice notes. The AI agent answers from your own products and policies, builds the cart and hands the chat to a person when it should.">
            <ChatSample />
          </Part>
          <Part flip title="Orders are paper slips" text="Each slip shows the city, the cash to collect and the one next step. Book TCS, Leopards, M&P, PostEx, Trax, Rocket, RapidXpk or DEX with your own account; labels, load sheets and tracking come with it. Try it here.">
            <SlipsSample />
          </Part>
          <Part title="Know who owes you, down to one parcel" text="Couriers collect your cash and pay it later. Add their statement and CodesApp reads it line by line: paid in full, paid short, not paid yet. Then you know exactly what to ask for.">
            <div className="ou-card ou-paper">
              <b>Courier statement</b><span className="ou-sm ou-mut ou-block">Sample, 4 of its lines</span>
              <ol>{LINES.map(([id, city, due, paid]) => (
                <li key={id} className={paid < due ? 'bad' : ''}>
                  <span className="ou-code">#{id}</span><span className="ou-grow ou-mut">{city}</span>
                  <span style={{ textAlign: 'right' }}><b className="ou-code" style={{ fontSize: 22 }}>{rs(paid)}</b>{paid < due ? <span className="ou-sm ou-c-stop ou-block" style={{ fontWeight: 700 }}>{rs(due - paid)} missing</span> : null}</span>
                  {paid < due ? null : <Check size={18} strokeWidth={3} className="ou-c-go" aria-label="matches" />}
                </li>
              ))}</ol>
            </div>
          </Part>
          <Part flip title="Your team in one place" text="Team chat, attendance, payroll and commissions, based on the work each person actually did. Everybody sees only what their job needs.">
            <div className="ou-card ou-team">
              <b style={{ fontSize: 19 }}>At work now</b><span className="ou-tag" style={{ marginLeft: 10 }}>Sample</span>
              {TEAM.map(([n, d, t, late]) => (
                <div key={n} className="ou-row"><span className="ou-av" aria-hidden="true">{n[0]}</span><span className="ou-grow"><b>{n}</b><span className="ou-sm ou-mut ou-block">{d}</span></span><span style={{ textAlign: 'right' }}><b className="ou-code" style={{ fontSize: 20 }}>{t}</b><span className={`ou-sm ou-block ${late ? 'ou-c-wait' : 'ou-mut'}`}>{late || 'in'}</span></span></div>
              ))}
            </div>
          </Part>
          <section className="ou-sec ou-also"><div className="ou-w"><h2>Also inside</h2><dl>{MORE.map(([t, d]) => <div key={t}><dt>{t}</dt><dd>{d}</dd></div>)}</dl></div></section>
        </div>

        <PricingSection initial={plans} contactHref={contact} />

        <section aria-label="Why teams pick CodesApp" className="ou-sec ou-facts"><div className="ou-w">{VALUES.map(([t, d]) => <div key={t}><h3>{t}</h3><p>{d}</p></div>)}</div></section>

        <section id="partners" aria-labelledby="partners-title" className="ou-sec ou-agency"><div className="ou-w">
          <div className="ou-say">
            <h2 id="partners-title">Run CodesApp for your clients</h2>
            <p>For agencies that set up WhatsApp, stores and order handling for online sellers. Your clients sign up and pay CodesApp directly, and can switch your access off at any time.</p>
            <div className="ou-ctas"><Link href="/partner/apply" className="ou-btn ink">Apply to become a partner</Link><Link href="/partner/login" className="ou-btn quiet">Partner sign in</Link></div>
          </div>
          <ol>{PARTNER_STEPS.map(([t, d], i) => <li key={t}><span className="ou-code" aria-hidden="true">{i + 1}</span><span><b>{t}</b><span>{d}</span></span></li>)}</ol>
        </div></section>

        <section id="faq" aria-labelledby="faq-title" className="ou-sec"><div className="ou-w ou-read"><h2 id="faq-title">Questions people ask first</h2><OuFaq items={FAQ} openFirst /></div></section>

        <section id="contact" aria-labelledby="contact-title" className="ou-last"><div className="ou-w">
          <h2 id="contact-title">See it with your own store</h2>
          <p>Message our team for a short walkthrough with your products and couriers. Every new workspace is reviewed by our team, usually within one working day.</p>
          <div className="ou-ctas"><a href={contact} className="ou-btn go">Talk to our team</a><Link href="/register" className="ou-btn night">Create your workspace</Link></div>
        </div></section>
      </main>
      <OuFoot here="home" />
      <PinnedCta />
    </div>
  );
}
