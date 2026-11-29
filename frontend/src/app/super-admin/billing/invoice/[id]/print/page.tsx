'use client';

import { useParams } from 'next/navigation';
import { InvoicePrintView } from '@/components/billing/invoice-print-view';

export const dynamic = 'force-dynamic';

// Super-admin: any client's invoice sheet + Download PDF (no impersonation needed).
export default function SuperAdminInvoicePrintPage() {
  const params = useParams<{ id: string }>();
  return (
    <InvoicePrintView
      endpoint={`/super-admin/billing/invoices/${Number(params?.id)}`}
      backHref="/super-admin/billing"
      backLabel="Back to invoices"
    />
  );
}
