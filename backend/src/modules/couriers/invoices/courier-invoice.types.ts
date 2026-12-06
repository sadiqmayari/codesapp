/**
 * Shapes shared by every courier-invoice parser.
 *
 * A courier's settlement statement is their record of what they collected and
 * what they owe the merchant. Every courier formats it differently (Rocket ships
 * a two-table XLSX; the others are unknown until we see a sample), so each gets
 * its own parser producing this ONE normalized shape — everything downstream
 * (matching, applying, the branded PDF) is courier-agnostic.
 */

/** One parcel row on the courier's statement, normalized. */
export interface ParsedInvoiceLine {
  /** Courier tracking / CN number — the primary key we match on. */
  trackingNumber: string;
  /** The merchant's own order reference as the courier recorded it (e.g. "34319"). */
  clientOrderId: string | null;
  /** The courier's raw status text for this parcel (e.g. "Delivered", "Arrival"). */
  status: string | null;
  /**
   * TRUE when the courier is remitting money for this parcel on this statement
   * (delivered + paid). Only paid lines drive shipment writes when applied.
   */
  paid: boolean;
  /** COD the courier collected from the customer (0 for undelivered/prepaid). */
  codAmount: number;
  /** Delivery charge deducted by the courier. */
  shippingCharge: number;
  /** Fuel surcharge deducted. */
  fuelSurcharge: number;
  gst: number;
  sst: number;
  /** Withholding tax deducted. */
  wht: number;
  /** What the merchant actually receives for this line (cod - deductions). */
  netTotal: number;
  city: string | null;
  customerName: string | null;
  qty: number | null;
  /** When the courier booked/created the parcel, if the statement says. */
  createdAt: Date | null;
  /**
   * Courier says DELIVERED but remitted no COD on this statement (M&P). Reconcile
   * decides: our order has nothing outstanding (prepaid) → settled like a paid
   * line; otherwise the COD isn't in this transfer → `deliveredUnpaid` (marked
   * delivered, never settled / marked paid). Charges are deducted either way.
   */
  needsPrepaidCheck?: boolean;
}

/** Statement-level totals, summed by the parser from its own rows. */
export interface ParsedInvoiceTotals {
  rows: number;
  paidRows: number;
  codCollected: number;
  shipping: number;
  fuel: number;
  tax: number;
  /** shipping + fuel + tax — everything the courier deducted. */
  deductions: number;
  /** codCollected - deductions — what the courier owes the merchant. */
  netPayable: number;
}

/** One settlement-level deduction/charge line for the branded statement's tax
 *  cards + breakup. `card:false` shows it in the breakup only, not as a card. */
export interface DeductionComponent {
  label: string;
  sublabel?: string;
  amount: number;
  card?: boolean;
  /** Service charges vs taxes — the view/PDF subtotal each group. Absent = inferred from the label. */
  group?: 'charges' | 'taxes';
}

/** A courier statement, normalized. */
export interface ParsedInvoice {
  /** The COURIER's invoice number, when the file carries one. */
  invoiceNumber: string | null;
  /** Optional cheque/payment reference printed under the invoice number. */
  chequeNumber?: string | null;
  /** Lines on the courier's invoice that belong to OTHER businesses on a
   *  shared courier account (TCS) — left out of this statement + totals. */
  excludedOtherAccount?: { lines: number; cod: number } | null;
  /** The date the courier generated the statement. */
  reportDate: Date | null;
  currency: string | null;
  lines: ParsedInvoiceLine[];
  totals: ParsedInvoiceTotals;
  /**
   * Settlement-level deduction components NOT represented per parcel (e.g.
   * Leopards bills delivery charges + GST on a different parcel set than the
   * delivered ones). Shown as tax cards + breakup lines; the parser owns the
   * labels since only it knows the courier's structure.
   */
  extraDeductions?: DeductionComponent[];
}

/** How a statement line resolved against our shipments. */
export type InvoiceMatchKind = 'tracking' | 'order' | 'none';

/** A parsed line plus what we found for it in CodesApp. */
export interface ReconciledLine extends ParsedInvoiceLine {
  matchedBy: InvoiceMatchKind;
  shipmentId: number | null;
  orderName: string | null;
  /** Our shipment status at reconcile time. */
  ourStatus: string | null;
  /** What we expect the courier to have collected (shopify_orders.total_outstanding). */
  expectedCod: number | null;
  /** Set when the invoice's COD differs from expectedCod — reported, never auto-fixed. */
  codMismatch: boolean;
  /** Advance order where the courier collected the advance too (paid ≈ total,
   *  expected = total - advance). The amount over is the advance. */
  advanceOvercharge?: number | null;
  /** Paid line whose shipment isn't delivered yet → will be promoted on apply. */
  willPromote: boolean;
  /** Paid line not yet settled → will get courier_settled_at on apply. */
  willSettle: boolean;
  alreadySettled: boolean;
  /** needsPrepaidCheck resolved as prepaid → settled with no COD (nothing to mark paid). */
  prepaid?: boolean;
  /**
   * needsPrepaidCheck resolved as NOT prepaid (COD still owed, or no matching
   * order): marked delivered on apply but NOT settled / marked paid / archived —
   * it stays in Pending payments until a statement carries its cash.
   */
  deliveredUnpaid?: boolean;
  /** Courier invoice number stamped from an uploaded account statement (Invoice
   *  import), joined by order name at PDF time. Printed in the download only. */
  courierInvoiceNumber?: string | null;
  /**
   * Shortfall resolution — set when a finance user "clears" this short-paid line
   * from the Shortfalls list. Stored on the line (no table): a resolved line is
   * excluded from the shortfalls rollup unless explicitly included. Purely a
   * bookkeeping marker — never touches settlement/apply state.
   */
  shortfallResolution?: 'disputed' | 'recovered' | 'written_off' | null;
  shortfallResolvedAt?: string | null; // ISO
  shortfallResolvedBy?: number | null; // user id
  shortfallNote?: string | null;
}

/** Counts + discrepancy lists shown in the preview and printed on the PDF. */
export interface ReconcileSummary {
  totalRows: number;
  paidRows: number;
  matched: number;
  unmatched: number;
  toPromote: number;
  toSettle: number;
  alreadySettled: number;
  codMismatches: number;
  /** Tracking numbers on the statement with no shipment in CodesApp. */
  unmatchedTracking: string[];
  /** Sample of COD discrepancies for the UI/PDF (capped). */
  codMismatchSamples: Array<{
    trackingNumber: string;
    orderName: string | null;
    invoiceCod: number;
    expectedCod: number | null;
    /** Set when this is an advance order the courier over-collected. */
    advanceOvercharge?: number | null;
  }>;
  /** Advance orders where the courier collected the advance as well. */
  advanceOvercharged?: number;
  /** Order names that will be flipped to delivered (capped sample). */
  promoteSamples: Array<{ trackingNumber: string; orderName: string | null; ourStatus: string | null }>;
  /** Delivered with no COD and the order was prepaid → settled (M&P). */
  prepaidSettled?: number;
  /** Delivered with no COD and the order still owes COD → stays pending (M&P). */
  deliveredUnpaid?: number;
  deliveredUnpaidSamples?: Array<{
    trackingNumber: string;
    orderName: string | null;
    expectedCod: number | null;
  }>;
  /** Cheque/payment reference carried through for display (e.g. Leopards). */
  chequeNumber?: string | null;
  /** See ParsedInvoice.excludedOtherAccount. */
  excludedOtherAccount?: { lines: number; cod: number } | null;
  /** Settlement-level deduction components (see ParsedInvoice.extraDeductions). */
  extraDeductions?: DeductionComponent[];
  /**
   * A manual settlement adjustment the tenant added to force the net payable to
   * match the courier's own portal total — a rounding fix, a waived charge, or a
   * credit the statement rows don't reflect (couriers' printed totals sometimes
   * disagree with the sum of their own line items). `amount` is a SIGNED delta to
   * net payable: negative reduces it, positive increases it. Purely a
   * display/print correction — it NEVER changes which parcels are settled on apply.
   */
  adjustment?: { label: string; amount: number } | null;
  /**
   * Parcels the statement calls delivered that we had received back (or that
   * are failed/returned). Held on apply — nothing promoted, settled or marked
   * paid — so a person decides (courier paid for a returned parcel, or the
   * receive scan was wrong).
   */
  heldConflicts?: Array<{ trackingNumber: string; orderName: string | null; reason: string }>;
  /** Short-paid lines kept open (not marked paid in Shopify) on apply. */
  shortPaidKeptOpen?: number;
  /** Live progress while the apply job runs. */
  progress?: {
    processed: number;
    total: number;
    /** Flipped to delivered because the statement says so. */
    promoted: number;
    /** COD reconciled in CodesApp (courier_settled_at). */
    settled: number;
    /** COD orders marked PAID in Shopify (the courier remitted the cash). */
    markedPaid: number;
    /** Orders archived in Shopify — delivered + paid is a finished order. */
    archived: number;
    failed: number;
    finished: boolean;
    errors: string[];
  };
}
