'use client';

import { useEffect, useState } from 'react';
import { apiFetch } from './api';

/** WooCommerce orders carry ids like `woo://<store>/<order>`. */
export function isWooGid(gid: string | null | undefined): boolean {
  return !!gid && gid.startsWith('woo://');
}

/** The shop system one order lives in, for labels ("Open in WooCommerce"). */
export function platformOf(gid: string | null | undefined): 'WooCommerce' | 'Shopify' {
  return isWooGid(gid) ? 'WooCommerce' : 'Shopify';
}

let cached: Promise<string> | null = null;

/**
 * The word for the workspace's shop system in labels that cover many orders:
 * "Shopify", "WooCommerce", or "your store" when it has both.
 */
export function usePlatformName(): string {
  const [name, setName] = useState('Shopify');
  useEffect(() => {
    let on = true;
    cached ??= apiFetch<Array<{ provider?: string }>>('/shopify/stores').then((rows) => {
      const kinds = new Set((Array.isArray(rows) ? rows : []).map((r) => r.provider ?? 'shopify'));
      if (kinds.size > 1) return 'your store';
      return kinds.has('woocommerce') ? 'WooCommerce' : 'Shopify';
    });
    cached
      .then((n) => on && setName(n))
      .catch(() => {
        cached = null;
      });
    return () => {
      on = false;
    };
  }, []);
  return name;
}

/** How a WooCommerce store gets its unfinished checkouts here. */
export const WOO_CARTS_HINT =
  'Install the CodesApp plugin on your store (Settings, Stores, Connect a store). Carts appear here when a shopper types a phone number or email at checkout but does not finish. Already installed? Update it to version 1.1.0 or newer.';
