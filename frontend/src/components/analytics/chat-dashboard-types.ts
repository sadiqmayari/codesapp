/** GET /api/analytics/dashboard, shared by the legacy page and the new design. */
import type { MessageCost } from '@/lib/crm-types';

export type ChatPreset = '1d' | '7d' | '30d' | '90d' | 'custom';

export interface Kpi {
  value: number;
  prev: number | null;
  deltaPct: number | null;
}
export interface ChatTrendPoint {
  bucket: string;
  sent: number;
  received: number;
  delivered: number;
  read: number;
}
export interface HeatPoint {
  dow: number;
  hour: number;
  count: number;
}
export interface ChatAgentRow {
  userId: number;
  name: string;
  sent: number;
  conversations: number;
  avgResponseSec: number | null;
  orders: number;
  orderValue: number;
  currency: string | null;
}
export interface TopContact {
  contactId: number;
  name: string;
  phone: string;
  messages: number;
  lastSeenAt: string | null;
}
export interface ChatDashboard {
  range: {
    from: string;
    to: string;
    prevFrom: string | null;
    prevTo: string | null;
    granularity: 'hour' | 'day';
    spanDays: number;
  };
  kpis: {
    messagesSent: Kpi;
    messagesReceived: Kpi;
    activeConversations: Kpi;
    uniqueContactsEngaged: Kpi;
    newContacts: Kpi;
    deliveryRate: Kpi;
    readRate: Kpi;
    replyRate: Kpi;
    avgFirstResponseSec: Kpi;
    botHandledPct: Kpi;
  };
  trend: ChatTrendPoint[];
  funnel: { sent: number; delivered: number; read: number; replied: number };
  statusBreakdown: { open: number; pending: number; resolved: number };
  hourlyHeatmap: HeatPoint[];
  agents: ChatAgentRow[];
  topContacts: TopContact[];
  cost: MessageCost;
  usage: {
    period: string;
    usage: {
      messagesSent: number;
      contactsStored: number;
      templatesUsed: number;
      webhookCalls: number;
      conversationsOpened: number;
    };
    limits: {
      contactLimit: number;
      templateLimit: number;
      userLimit: number;
    } | null;
  };
}
