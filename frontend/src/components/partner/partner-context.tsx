'use client';

import { createContext, useContext } from 'react';
import type { PartnerMe } from '@/lib/agency';

export const PartnerCtx = createContext<PartnerMe | null>(null);
/** The signed-in agency + person (inside /partner pages only). */
export const usePartner = () => useContext(PartnerCtx);
