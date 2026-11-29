import type { Metadata } from 'next';
import Link from 'next/link';
import { LEGAL_CONTACT, LEGAL_ENTITY, LegalPage, LegalSection } from '@/components/legal/legal-page';

export const metadata: Metadata = {
  title: 'Terms of Service — CodesApp',
  description: 'The terms for using CodesApp, the WhatsApp CRM and order-operations platform by Codentra.',
  alternates: { canonical: '/terms' },
};

export default function TermsPage() {
  return (
    <LegalPage title="Terms of Service" updated="29 November 2026">
      <p>
        These terms apply to CodesApp (apps.codentra.pk), provided by <strong className="text-ink">{LEGAL_ENTITY}</strong>{' '}
        (&ldquo;Codentra&rdquo;, &ldquo;we&rdquo;). By creating a workspace or using CodesApp you agree to them on behalf of
        your business.
      </p>

      <LegalSection title="Your workspace">
        <ul className="list-disc space-y-1 pl-5">
          <li>New workspaces are reviewed before they are switched on. We may decline or close a workspace that breaks these terms.</li>
          <li>You are responsible for your team&apos;s accounts, the roles you give them and keeping passwords safe.</li>
          <li>You must give accurate business details and keep your contact email working.</li>
        </ul>
      </LegalSection>

      <LegalSection title="Acceptable use">
        <ul className="list-disc space-y-1 pl-5">
          <li>Follow the WhatsApp Business, Meta, Shopify and courier policies that apply to the accounts you connect.</li>
          <li>Message only people who agreed to hear from you, and honour opt-outs (CodesApp stops broadcasts to anyone who replies STOP).</li>
          <li>Don&apos;t send spam, scams, illegal content, or try to break, overload or reverse-engineer the service.</li>
        </ul>
      </LegalSection>

      <LegalSection title="Plans, invoices and suspension">
        <ul className="list-disc space-y-1 pl-5">
          <li>Your plan sets your price, currency, limits and included modules, as shown in Billing.</li>
          <li>Plans bill in 30-day cycles from the day your workspace is switched on. Any setup fee is on the first invoice. AI usage, if your plan includes it, is added to the next invoice.</li>
          <li>Invoices are due 7 days after they are issued. A workspace with an invoice more than 3 days overdue may be suspended until it is paid.</li>
          <li>Meta charges for WhatsApp conversations and calls are billed by Meta to your own WhatsApp Business account, not by us.</li>
          <li>You can ask to change plan from Billing; the change applies once we approve it.</li>
        </ul>
      </LegalSection>

      <LegalSection title="Your data">
        <p>
          You own the data you put in CodesApp. We process it to run the service as described in the{' '}
          <Link href="/privacy" className="text-brand-600 underline">Privacy policy</Link>. You can ask for it to be deleted at any time
          (see <Link href="/data-deletion" className="text-brand-600 underline">data deletion</Link>).
        </p>
      </LegalSection>

      <LegalSection title="Third-party services">
        <p>
          CodesApp connects to services run by others (Meta, Shopify, WooCommerce, couriers, Google, TikTok, AI providers).
          Their availability and rules are outside our control, and a change on their side can change or stop a feature.
        </p>
      </LegalSection>

      <LegalSection title="Availability and liability">
        <p>
          We work to keep CodesApp running but provide it &ldquo;as is&rdquo;, without a guarantee that it will never be
          interrupted. To the extent the law allows, our total liability for any claim is limited to the fees you paid us in
          the 3 months before the claim, and we are not liable for lost profits or indirect losses.
        </p>
      </LegalSection>

      <LegalSection title="Ending the service">
        <p>
          You can stop using CodesApp at any time and ask us to delete your workspace. We may suspend or close a workspace
          for unpaid invoices or for breaking these terms, and will tell the account owner by email.
        </p>
      </LegalSection>

      <LegalSection title="Changes, law and contact">
        <p>
          We may update these terms; the date above shows the latest version. These terms are governed by the laws of
          Pakistan. Questions: <strong className="text-ink">{LEGAL_CONTACT}</strong>.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
