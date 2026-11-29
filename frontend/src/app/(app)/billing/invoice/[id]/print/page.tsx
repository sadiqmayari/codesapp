'use client';

import { useParams } from 'next/navigation';
import { InvoicePrintView } from '@/components/billing/invoice-print-view';

// Tenant invoice sheet + PDF (lives under (app)/ so the JWT + onboarding gates apply).
export default function InvoicePrintPage() {
  const params = useParams<{ id: string }>();
  return <InvoicePrintView endpoint={`/billing/invoices/${Number(params?.id)}`} backHref="/billing" />;
}
