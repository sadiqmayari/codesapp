'use client';

/**
 * One courier statement as a paper (new design). Presentation only: the figures
 * are the ones CourierInvoiceViewModal loaded, the PDF button is its own.
 */
import { Download, Loader2 } from 'lucide-react';
import { fmtDate } from '@/lib/utils';
import { deductionGroup, type CourierDeductionComponent, type CourierInvoiceAdjustment, type CourierInvoiceTotals } from '@/lib/couriers';

export interface StatementDocData {
  courierName: string;
  invoiceNumber: string | null;
  chequeNumber?: string | null;
  reportDate: string | null;
  currency: string | null;
  status: string;
  pdfUrl: string | null;
  totals: CourierInvoiceTotals;
  taxBreakdown: CourierDeductionComponent[] | null;
  adjustment: CourierInvoiceAdjustment | null;
}

export function StatementDocNew({
  inv,
  pdfBusy,
  onPdf,
  onClose,
}: {
  inv: StatementDocData;
  pdfBusy: boolean;
  onPdf: () => void;
  onClose: () => void;
}) {
  const cur = inv.currency ?? 'PKR';
  const sym = cur === 'PKR' ? 'Rs' : cur;
  const n = (v: number) => Math.round(v).toLocaleString('en-US');
  const all = inv.taxBreakdown ?? [];
  const charges = all.filter((t) => deductionGroup(t) === 'charges');
  const taxes = all.filter((t) => deductionGroup(t) === 'taxes');
  const sum = (xs: CourierDeductionComponent[]) => xs.reduce((s, x) => s + x.amount, 0);
  const t = inv.totals;
  const top = Math.max(1, t.codCollected);
  const w = (v: number) => `${Math.max(0, Math.min(100, (v / top) * 100))}%`;
  const adj = inv.adjustment && inv.adjustment.amount !== 0 ? inv.adjustment : null;
  const part = (title: string, items: CourierDeductionComponent[]) =>
    items.length ? (
      <div className="nkm-cut">
        <div>
          <span>{title}</span>
          <span className="nkm-n">−{n(sum(items))}</span>
        </div>
        {items.map((c, i) => (
          <div key={i}>
            <span className="nkm-dm">{c.sublabel ? `${c.label} (${c.sublabel})` : c.label}</span>
            <span className="nkm-n q">{n(c.amount)}</span>
          </div>
        ))}
      </div>
    ) : null;
  return (
    <div className="nk-stack">
      <div className="nkm-doc">
        <div className="nkm-doc-h">
          <div>
            <p>Statement of cash collected</p>
            <h3>{inv.courierName}</h3>
            <p>
              No. {inv.invoiceNumber ?? '—'}
              {inv.chequeNumber ? ` · Cheque ${inv.chequeNumber}` : ''}
            </p>
          </div>
          <p style={{ textAlign: 'right' }}>
            {inv.reportDate ? fmtDate(inv.reportDate) : 'No date on it'}
            {inv.status !== 'applied' && (
              <>
                <br />
                <b>Not applied yet</b>
              </>
            )}
          </p>
        </div>
        <div className="nkm-cuts">
          <div className="nkm-cut" style={{ borderTop: 0, paddingTop: 0 }}>
            <div>
              <span>Collected from customers</span>
              <span className="nkm-n" style={{ fontSize: 26 }}>
                <span style={{ fontSize: '0.55em', marginRight: 4 }}>{sym}</span>
                {n(t.codCollected)}
              </span>
            </div>
            <div>
              <span className="nkm-dm">{n(t.paidRows)} delivered parcels</span>
            </div>
          </div>
          <span className="nkm-flow" aria-hidden="true">
            <i style={{ width: w(t.netPayable), background: '#12b76a' }} />
            <i style={{ width: w(sum(charges)), background: '#5d6674' }} />
            <i style={{ width: w(sum(taxes)), background: '#b9c4cc' }} />
          </span>
          {part(`${inv.courierName} charges`, charges)}
          {part('Taxes', taxes)}
          <div className="nkm-cut">
            <div>
              <span>Taken off in total</span>
              <span className="nkm-n">−{n(t.deductions)}</span>
            </div>
          </div>
          {adj && (
            <div className="nkm-cut">
              <div>
                <span>{adj.label || 'Your correction'}</span>
                <span className="nkm-n">
                  {adj.amount < 0 ? '−' : '+'}
                  {n(Math.abs(adj.amount))}
                </span>
              </div>
            </div>
          )}
          <div className="nkm-net">
            <span>To your bank</span>
            <span className="nkm-n">
              <span style={{ fontSize: '0.55em', marginRight: 4 }}>{sym}</span>
              {n(t.netPayable)}
            </span>
          </div>
        </div>
      </div>
      <div className="nkm-row">
        <button type="button" className="nkm-btn nkm-grow" onClick={onClose}>
          Close
        </button>
        {inv.pdfUrl && (
          <button type="button" className="nkm-btn ink nkm-grow" disabled={pdfBusy} onClick={onPdf}>
            {pdfBusy ? <Loader2 size={18} className="animate-spin" /> : <Download size={18} />} Save as PDF
          </button>
        )}
      </div>
    </div>
  );
}
