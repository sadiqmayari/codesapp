'use client';

/**
 * App design switch ("legacy" = the current app, "new" = the redesign).
 *
 * The super-admin assigns a design per workspace (`companies.ui_design`,
 * returned by /auth/me as `company.design`). While the redesign is being
 * rolled out, a person on a "new" workspace may go back to the old design on
 * their own device (`localStorage.ca_design_legacy`).
 *
 * Effective = workspace 'new' AND not opted out on this device.
 * Written to `<html data-design>`; `app/design-new.css` restyles under it.
 */
import { useSyncExternalStore } from 'react';

export type Design = 'legacy' | 'new';

const OPT_OUT_KEY = 'ca_design_legacy';
/** Last workspace design seen on this device: lets the boot script paint the right look before /auth/me answers. */
const HINT_KEY = 'ca_design_hint';

let workspace: Design = 'legacy';
const subs = new Set<() => void>();

function optedOut(): boolean {
  try {
    return window.localStorage.getItem(OPT_OUT_KEY) === '1';
  } catch {
    return false;
  }
}

export function effectiveDesign(): Design {
  if (typeof window === 'undefined') return 'legacy';
  return workspace === 'new' && !optedOut() ? 'new' : 'legacy';
}

function apply() {
  if (typeof document === 'undefined') return;
  const d = effectiveDesign();
  if (d === 'new') document.documentElement.setAttribute('data-design', 'new');
  else document.documentElement.removeAttribute('data-design');
  subs.forEach((f) => f());
}

/** Called by AuthProvider with the design from /auth/me (null = signed out). */
export function setWorkspaceDesign(d: Design | null | undefined) {
  workspace = d === 'new' ? 'new' : 'legacy';
  try {
    if (workspace === 'new') window.localStorage.setItem(HINT_KEY, 'new');
    else window.localStorage.removeItem(HINT_KEY);
  } catch {
    /* ignore */
  }
  apply();
}

/** The design the super-admin assigned to this workspace. */
export function workspaceDesign(): Design {
  return workspace;
}

/** This person, this device: use the old design (true) or the assigned one (false). */
export function setUseOldDesign(old: boolean) {
  try {
    if (old) window.localStorage.setItem(OPT_OUT_KEY, '1');
    else window.localStorage.removeItem(OPT_OUT_KEY);
  } catch {
    /* ignore */
  }
  apply();
}

export function usesOldDesign(): boolean {
  return typeof window !== 'undefined' && optedOut();
}

const subscribe = (f: () => void) => {
  subs.add(f);
  return () => {
    subs.delete(f);
  };
};

/** Re-renders when the design changes (super-admin switch or personal choice). */
export function useDesign(): Design {
  return useSyncExternalStore(subscribe, effectiveDesign, () => 'legacy' as Design);
}
/** The workspace's assigned design (for showing the "old / new" link). */
export function useWorkspaceDesign(): Design {
  return useSyncExternalStore(subscribe, workspaceDesign, () => 'legacy' as Design);
}
