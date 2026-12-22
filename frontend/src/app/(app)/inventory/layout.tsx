'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/utils';
import { useAuth } from '@/context/auth-context';
import { WAREHOUSE_INVENTORY_PATHS } from '@/components/app-shell/nav-config';
import { ActiveMarker } from '@/components/motion/active-marker';
import { useDesign } from '@/lib/design';
import { ToolsLine } from '@/components/new/stock/stock-parts';

/**
 * Inventory module shell — one tab bar for every inventory screen. Hidden on
 * full-page editors (new / edit product) and the legacy /inventory/<id>
 * deep-link redirect.
 */
const TABS: Array<{ href: string; label: string }> = [
  { href: '/inventory', label: 'Catalogue' },
  { href: '/inventory/alerts', label: 'Alerts' },
  { href: '/inventory/reorder', label: 'Reorder' },
  { href: '/inventory/purchase-orders', label: 'Purchase orders' },
  { href: '/inventory/counts', label: 'Counts' },
  { href: '/inventory/transfers', label: 'Transfers' },
  { href: '/inventory/ledger', label: 'Ledger' },
  { href: '/inventory/suppliers', label: 'Suppliers' },
  { href: '/inventory/analytics', label: 'Analytics' },
];
/** The same pages in the words of the new design. */
const NEW_LABELS: Record<string, string> = {
  '/inventory': 'Stock',
  '/inventory/reorder': 'Order again',
  '/inventory/transfers': 'Between places',
  '/inventory/ledger': 'History',
  '/inventory/analytics': 'What earns',
};

export default function InventoryLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() ?? '';
  const { user } = useAuth();
  const manage = user?.role === 'owner' || user?.role === 'admin';
  // warehouse roles only see their floor screens
  const tabs = manage ? TABS : TABS.filter((t) => WAREHOUSE_INVENTORY_PATHS.includes(t.href));
  const hide = /^\/inventory\/\d+$/.test(pathname) || pathname.startsWith('/inventory/products/');
  const active = (href: string) =>
    href === '/inventory' ? pathname === '/inventory' : pathname === href || pathname.startsWith(`${href}/`);
  const isNew = useDesign() === 'new';
  if (isNew) {
    return (
      <div className="flex min-h-full flex-col" data-nkx="stock">
        {!hide && (
          <ToolsLine
            label="Stock pages"
            items={tabs.map((t) => ({ href: t.href, label: NEW_LABELS[t.href] ?? t.label, active: active(t.href) }))}
          />
        )}
        <div className="flex-1">{children}</div>
      </div>
    );
  }
  return (
    <div className="flex min-h-full flex-col">
      {!hide && (
        <nav aria-label="Inventory sections" className="border-b border-line bg-surface">
          <div className="mx-auto flex max-w-[1400px] gap-1 overflow-x-auto px-4 sm:px-6">
            {tabs.map((t) => (
              <Link
                key={t.href}
                href={t.href}
                aria-current={active(t.href) ? 'page' : undefined}
                className={cn(
                  'relative whitespace-nowrap border-b-2 border-transparent px-3 py-3 text-sm font-semibold transition-colors',
                  active(t.href) ? 'text-ink' : 'text-muted hover:text-ink',
                )}
              >
                {t.label}
                {active(t.href) && <ActiveMarker id="inventory-tab" className="-bottom-0.5" />}
              </Link>
            ))}
          </div>
        </nav>
      )}
      <div className="flex-1">{children}</div>
    </div>
  );
}
