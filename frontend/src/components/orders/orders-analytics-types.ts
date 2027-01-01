/** GET /api/analytics/orders, shared by the legacy page and the new design. */
import type { SalesBreakdown } from '@/components/ui/sales-breakdown';

export interface Kpi {
  value: number;
  prev: number | null;
  deltaPct: number | null;
}
export interface CourierRow {
  courier: string;
  courierName: string;
  delivered: number;
  failed: number;
  inTransit: number;
  deliveredAmount: number;
  codOutstanding: number;
}
export interface AgentRow {
  userId: number;
  name: string;
  orders: number;
  amount: number;
  currency: string | null;
}
export interface TrendRow {
  bucket: string;
  orders: number;
  sales: number;
  gross?: number;
  net?: number;
  delivered: number;
}
export interface StoreSplitRow {
  storeId: number;
  label: string;
  isPrimary: boolean;
  orders: number;
  sales: number;
  gross?: number;
  net?: number;
  netPrev?: number | null;
  ordersPrev?: number | null;
  shipped: number;
  delivered: number;
  deliveryRate: number | null;
  codOutstanding: number;
}
export interface OrdersAnalytics {
  range: { granularity: 'hour' | 'day'; spanDays: number };
  currency: string | null;
  salesBreakdown?: SalesBreakdown;
  kpis: {
    gross?: Kpi;
    net?: Kpi;
    sales: Kpi;
    salesActive: Kpi;
    deliveredAmount: Kpi;
    failedAmount: Kpi;
    orders: Kpi;
    ordersNet: Kpi;
    delivered: Kpi;
  };
  delivery: {
    shipped: number;
    delivered: number;
    failed: number;
    deliveryRate: number | null;
    codOutstanding: number;
    codCollected: number;
  };
  byCourier: CourierRow[];
  byAgent: AgentRow[];
  trend: TrendRow[];
  // Multi-Store additions.
  multiStore?: boolean;
  storeId?: number | null;
  storeSplit?: StoreSplitRow[];
}

export type PresetKey = 'today' | 'yesterday' | 'month' | 'last_month' | 'custom';
