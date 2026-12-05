import type { Metadata } from 'next';
import Link from 'next/link';
import { LEGAL_CONTACT, LEGAL_ENTITY, LegalPage, LegalSection } from '@/components/legal/legal-page';

// Public, static. The privacy policy URL for the CodesApp Meta app and the
// signup form's "Privacy policy" link. Outside (app) and middleware-protected
// prefixes, so it renders without a session.

export const metadata: Metadata = {
  title: 'Privacy Policy — CodesApp',
  description: 'What data CodesApp collects, why, who processes it and how to delete it.',
  alternates: { canonical: '/privacy' },
};

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy Policy" updated="6 December 2026">
      <p>
        CodesApp (apps.codentra.pk) is a customer-engagement and order-operations platform run by{' '}
        <strong className="text-ink">{LEGAL_ENTITY}</strong> (&ldquo;Codentra&rdquo;, &ldquo;we&rdquo;), Pakistan.
        Businesses (&ldquo;customers&rdquo;) use it to talk to their own buyers on WhatsApp, Messenger and
        Instagram and to manage their orders, deliveries and stock. This policy explains what we collect and
        what we do with it.
      </p>

      <LegalSection title="Who controls the data">
        <p>
          For a business&apos;s own account details, Codentra is the controller. For the conversations, contacts
          and orders a business handles in CodesApp, <strong className="text-ink">that business is the controller</strong>{' '}
          and Codentra processes the data on its behalf and on its instructions.
        </p>
      </LegalSection>

      <LegalSection title="What we collect">
        <ul className="list-disc space-y-1 pl-5">
          <li><b>Account data</b>: names, emails, phone numbers and roles of a business&apos;s team, and the company name and address.</li>
          <li><b>Connected accounts</b>: access tokens for WhatsApp Business, Facebook Pages, Instagram, Shopify, WooCommerce, Google, TikTok and couriers that a business connects. Tokens and secrets are stored encrypted (AES-256-GCM).</li>
          <li><b>Messages and contacts</b>: the messages, media, names and phone numbers or social ids exchanged between a business and its buyers through Meta&apos;s official APIs.</li>
          <li><b>Orders and deliveries</b>: order, payment, courier and stock records a business syncs from its store and couriers.</li>
          <li><b>Usage data</b>: sign-in times, IP address, actions taken (audit log) and, for team attendance, check-in times and the office network used.</li>
          <li><b>Signup source</b>: when you sign up, the plan you picked and how you found us (for example a campaign link or referring site).</li>
        </ul>
      </LegalSection>

      <LegalSection title="How we use it">
        <ul className="list-disc space-y-1 pl-5">
          <li>To run the service: deliver and receive messages, sync orders, book couriers and show reports.</li>
          <li>To keep accounts secure, prevent abuse and investigate problems.</li>
          <li>To bill the business for its plan and usage.</li>
          <li>To contact account owners about their account, invoices and service changes.</li>
        </ul>
        <p>We do not sell personal data and do not use a business&apos;s customer conversations to advertise to anyone.</p>
      </LegalSection>

      <LegalSection title="Meta platform data">
        <p>
          Data received from WhatsApp, Facebook and Instagram is used only to provide CodesApp features to the
          business that connected the account (its inbox, comments, posts and ad reports). It is not shared with
          other businesses on CodesApp, and each workspace&apos;s data is kept separate.
        </p>
      </LegalSection>

      <LegalSection title="Who processes data for us">
        <p>We share data only with providers needed to run the features a business turns on:</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>Meta (WhatsApp, Messenger, Instagram, Facebook) — messaging, comments, posts and ads.</li>
          <li>Shopify and WooCommerce — the business&apos;s own store.</li>
          <li>Courier companies the business connects — booking and tracking parcels.</li>
          <li>AI providers (Anthropic, OpenAI) — only when the business turns on AI features, to draft or send replies.</li>
          <li>Google and TikTok — only when the business connects Google Drive, Google Ads, YouTube or TikTok.</li>
          <li>Hosting, email delivery and network providers that run our servers.</li>
        </ul>
      </LegalSection>

      <LegalSection title="Cookies and advertising">
        <p>
          The CodesApp app itself uses only the cookies it needs to keep you signed in. Our public parcel tracking
          pages (track.codentra.pk and the order tracking links stores send their buyers) show advertising from{' '}
          <strong className="text-ink">Google AdSense</strong>.
        </p>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            Third-party vendors, including Google, use cookies to serve ads based on a visitor&apos;s previous visits
            to this website or other websites.
          </li>
          <li>
            Google&apos;s use of advertising cookies enables it and its partners to serve ads based on visits to our
            sites and/or other sites on the Internet.
          </li>
          <li>
            You can opt out of personalised advertising in{' '}
            <a href="https://adssettings.google.com" target="_blank" rel="noopener noreferrer" className="text-brand-600 underline">
              Google Ads Settings
            </a>
            , or opt out of some third-party vendors&apos; use of cookies at{' '}
            <a href="https://www.aboutads.info/choices" target="_blank" rel="noopener noreferrer" className="text-brand-600 underline">
              aboutads.info
            </a>
            . Learn more in{' '}
            <a href="https://policies.google.com/technologies/partner-sites" target="_blank" rel="noopener noreferrer" className="text-brand-600 underline">
              how Google uses data from partner sites
            </a>
            .
          </li>
          <li>
            We never pass your name, phone number, address or order details to advertisers. Tracking pages show only
            what is needed to follow a parcel.
          </li>
        </ul>
      </LegalSection>

      <LegalSection title="How long we keep it">
        <ul className="list-disc space-y-1 pl-5">
          <li>Media files in conversations are deleted automatically 30 days after they are received.</li>
          <li>Other data is kept while the business has an account, then deleted on request (see below).</li>
          <li>Invoices and records the law requires us to keep are retained only for that period.</li>
        </ul>
      </LegalSection>

      <LegalSection title="Your choices and deletion">
        <p>
          You can ask to see, correct or delete your data. Follow the steps on the{' '}
          <Link href="/data-deletion" className="text-brand-600 underline">data deletion page</Link>, or email{' '}
          <strong className="text-ink">{LEGAL_CONTACT}</strong>. If you messaged a business that uses CodesApp,
          that business controls your conversation; you can ask it, or us, to delete it.
        </p>
      </LegalSection>

      <LegalSection title="Security">
        <p>
          Access is limited by role, every workspace is isolated, secrets are encrypted at rest and all traffic uses
          HTTPS. No system is perfectly secure; if we learn of a breach affecting your data we will tell the affected
          business without undue delay.
        </p>
      </LegalSection>

      <LegalSection title="Changes and contact">
        <p>
          We will post any change here and update the date above. Questions: <strong className="text-ink">{LEGAL_CONTACT}</strong>.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
