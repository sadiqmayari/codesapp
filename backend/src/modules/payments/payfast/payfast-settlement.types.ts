/**
 * Shapes for PayFast settlement reconciliation. The tenant uploads PayFast's
 * transaction export (one row per online payment) and, optionally, the
 * settlement summary (one row per payout batch). We resolve each transaction to
 * a Shopify order via `gateway_payment_ref` (== the file's `Order_Id`), group
 * transactions into payout batches (settlement date + rail/bank), and emit a
 * consolidated statement.
 */

/** One transaction from the PayFast transaction export, normalized. */
export interface PayfastTxn {
  /** PayFast `Order_Id` — equals the order's SALE transaction paymentId. Join key. */
  paymentId: string;
  /** PayFast internal transaction UUID (informational). */
  transactionId: string | null;
  /** Payment method (VISA / MASTER / EasyPaisa / JazzCash / bank / RAAST …). */
  issuer: string;
  txnDate: Date | null;
  /** Date-only payout day (the batching key). ISO yyyy-mm-dd string. */
  settlementDate: string | null;
  /** Gross charged to the customer (Transaction_Amount). */
  amount: number;
  /** Merchant amount after MDR+GST (Merchant_Amount) — what's paid out. */
  merchantAmount: number;
  /** MDR + GST-on-MDR (Total_MDR_Amount) — the combined charge. */
  fee: number;
  /** MDR only (the processing fee, MDR_Amount). */
  mdr: number;
  /** GST charged on the MDR (Tax). fee = mdr + gst. */
  gst: number;
  /** Withholding income + sales tax (Total_Tax_Amount). */
  whtSt: number;
}

/** One payout batch from the settlement summary file (cross-check + bank label). */
export interface PayfastSummaryRow {
  settlementDate: string | null; // yyyy-mm-dd
  bank: string;
  count: number;
  gross: number;
  merchant: number;
  /** WHT+ST actually withheld for this batch (0 on batches with no withholding). */
  whtSt: number;
  /** Refund/Adj + Deductions + Wrong Debit Adjustment PayFast took off this
   *  payout (positive = deducted). Merchant Amount is already AFTER refunds. */
  adjustments: number;
  /** Net Amount column (what reached the bank), when present. */
  net: number | null;
}

export interface ParsedPayfast {
  merchantId: string | null;
  periodStart: string | null; // yyyy-mm-dd
  periodEnd: string | null;
  currency: string;
  txns: PayfastTxn[];
  summaryRows: PayfastSummaryRow[]; // [] when no summary file uploaded
  /** `Refund` rows of the transaction file — money PayFast clawed back from a
   *  payout. Never reconciled; shown inside the payout they were deducted from. */
  refunds: PayfastTxn[];
  totals: {
    txns: number;
    gross: number;
    fees: number;
    mdr: number;
    gst: number;
    whtSt: number;
    received: number;
  };
}

/** One transaction after order resolution — what a statement line shows. */
export interface ReconciledPayfastTxn extends PayfastTxn {
  /** Resolved Shopify order name (e.g. "#35125"), or null if unmatched. */
  orderName: string | null;
  orderGid: string | null;
  /** Courier invoice number stamped on the order (invoice-import feature); only
   *  populated when the tenant has invoice-import enabled, else null. */
  courierInvoiceNumber?: string | null;
  /** True when this order was already reconciled by an EARLIER statement at the
   *  time this one was parsed (overlap / re-upload). Apply won't re-stamp it. */
  alreadyReconciled?: boolean;
  /** The settlement id that already reconciled this order, if any. */
  reconciledSettlementId?: number | null;
  /** WHT ACTUALLY withheld for this txn: its whtSt when its settlement batch
   *  carries withholding (per the summary), else 0. The raw `whtSt` is the file's
   *  computed figure, which is NOT deducted on no-WHT batches (e.g. wallet). */
  actualWht: number;
}

/** One payout batch = one settlement (date + rail/bank) with its member orders. */
export interface PayfastBatch {
  settlementDate: string | null;
  bank: string; // resolved from the summary when available, else the rail label
  rail: 'card' | 'wallet';
  count: number;
  gross: number;
  /** Processing fee = MDR + GST on MDR (Total_MDR). */
  fees: number;
  /** WHT+ST actually withheld for this batch (from the summary; 0 if none). */
  whtSt: number;
  /** Refunds / deductions PayFast took off this payout (summary file). */
  adjustments?: number;
  /** The refund transactions behind `adjustments` (when the file carries them). */
  refunds?: ReconciledPayfastTxn[];
  /** NET received = gross - fees - whtSt - adjustments (what reaches the bank). */
  received: number;
  /** Cross-check against the summary file (null when no summary uploaded). */
  summaryMatched: boolean | null;
  txns: ReconciledPayfastTxn[];
}

export interface PayfastReconcileSummary {
  totalTxns: number;
  matchedTxns: number;
  unmatchedTxns: number;
  /** Sample of unmatched paymentIds (for the preview). */
  unmatchedSamples: Array<{ paymentId: string; amount: number; issuer: string }>;
  /** Matched orders an EARLIER statement already reconciled (overlap warning). */
  alreadyReconciledTxns?: number;
  alreadyReconciledSamples?: Array<{ paymentId: string; amount: number; orderName: string }>;
  batches: number;
  /** Grand totals across all batches. */
  grandGross: number;
  grandFees: number;
  grandMdr: number;
  grandGst: number;
  grandWhtSt: number;
  grandReceived: number;
  /** Refunds / deductions taken off payouts (summary file). */
  grandAdjustments?: number;
  refundTxns?: number;
  /** Payouts PayFast listed twice in the summary file; the extra copy is ignored. */
  repeatedPayouts?: PayfastSummaryRow[];
  /** Present after apply. */
  progress?: {
    processed: number;
    total: number;
    reconciled: number;
    markedPaid: number;
    failed: number;
    finished: boolean;
    errors: string[];
  };
}
