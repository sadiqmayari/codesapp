import type { Metadata } from 'next';
import { LEGAL_CONTACT as CONTACT, LegalPage, LegalSection } from '@/components/legal/legal-page';

// Public page (no login) — the "User data deletion → Data deletion
// instructions URL" Meta requires for App Review:
//   https://apps.codentra.pk/data-deletion
// Not under any PROTECTED_PREFIXES in middleware.ts, and outside the (app)
// group, so it renders without the auth gate. Static: no API calls.

export const metadata: Metadata = {
  title: 'Data Deletion Instructions — CodesApp',
  description:
    'How to request deletion of your data from CodesApp, the Codentra customer-engagement platform.',
  alternates: { canonical: '/data-deletion' },
};

const UPDATED = '20 November 2026';

export default function DataDeletionPage() {
  return (
    <LegalPage title="Data Deletion Instructions" updated={UPDATED} here="deletion">
        <p>
          CodesApp (apps.codentra.pk) is a customer-engagement platform that businesses use to
          manage conversations with their customers on WhatsApp, Messenger and Instagram. This page
          explains how to request deletion of the data CodesApp holds about you.
        </p>

        <LegalSection title="What data we hold">
          <ul>
            <li>Account details of business users (name, email, phone, company).</li>
            <li>
              Access tokens for connected Meta accounts (WhatsApp Business, Facebook, Instagram),
              stored encrypted.
            </li>
            <li>
              Contacts, conversations, messages and media exchanged between a business and its
              customers.
            </li>
            <li>Order and delivery records a business chooses to sync into CodesApp.</li>
          </ul>
        </LegalSection>

        <LegalSection title="If you use CodesApp for your business">
          <p>
            Email <strong>{CONTACT}</strong> from the email address on your
            CodesApp account, with the subject <strong>“Data deletion request”</strong>.
            Tell us whether you want your whole account deleted or only specific data (for example,
            a disconnected WhatsApp number).
          </p>
          <p>
            You can also disconnect CodesApp from Meta at any time: in Facebook go to{' '}
            <strong>Settings &amp; privacy → Settings → Business integrations</strong>,
            select CodesApp and choose <strong>Remove</strong>. This revokes our
            access to your Meta assets immediately.
          </p>
        </LegalSection>

        <LegalSection title="If you messaged a business that uses CodesApp">
          <p>
            The business you contacted controls your conversation data. Ask that business to delete
            it, or email <strong>{CONTACT}</strong> with the subject{' '}
            <strong>“Data deletion request”</strong>, the phone number or
            account you messaged from, and the name of the business. We will verify the request and
            delete the data or pass it to that business to action.
          </p>
        </LegalSection>

        <LegalSection title="What happens next">
          <ul>
            <li>We confirm we received your request within 3 business days.</li>
            <li>Connected Meta access tokens are revoked as soon as the request is verified.</li>
            <li>Your data is deleted from our live systems within 30 days, and we confirm by email.</li>
            <li>Copies in encrypted backups are overwritten within a further 90 days.</li>
            <li>
              Records we must keep by law (for example, invoices) are retained only for the period
              required, then deleted.
            </li>
          </ul>
          <p>Media files in conversations are also deleted automatically 30 days after they are received.</p>
        </LegalSection>

        <LegalSection title="Contact">
          <p>
            Questions about this page or your data: <strong>{CONTACT}</strong>.
          </p>
        </LegalSection>
    </LegalPage>
  );
}
