'use client';

import { useEffect } from 'react';

/**
 * New design, phones only: hand-built tables inside the page become cards.
 *
 * The shared DataTable already carries its own card hooks. The ~50 older tables
 * do not, so this reads each table's header row and writes the column name onto
 * every body cell (`data-label`), then marks the table `data-cards="auto"`.
 * design-new.css does the rest. Nothing here changes data or React state: only
 * two attributes that React never sets, so a re-render keeps or re-adds them.
 *
 * A table keeps its table shape when cards would mislead:
 *  - it says so (`data-keep-table`), or
 *  - it has no header row, merged cells, or more than MAX_COLS columns
 *    (calendars, heatmaps and month grids), or
 *  - it already fits the phone's width.
 */
const MAX_COLS = 9;
const PHONE = '(max-width: 639px)';

function label(table: HTMLTableElement) {
  if (table.dataset.ui === 'table' || table.hasAttribute('data-keep-table')) return;
  const head = table.tHead?.rows[table.tHead.rows.length - 1];
  if (!head || table.tHead!.rows.length > 1) return;
  const heads = Array.from(head.cells);
  if (heads.length < 2 || heads.length > MAX_COLS) return;
  if (heads.some((h) => h.colSpan > 1)) return;
  // A table that already fits the screen reads better as a table (a statement
  // with three number columns). Measured once, while it still has table shape.
  if (table.dataset.cards !== 'auto') {
    const box = table.parentElement;
    if (box && table.scrollWidth <= box.clientWidth + 4) return;
  }
  const names = heads.map((h) => (h.textContent || '').replace(/\s+/g, ' ').trim());

  let ok = true;
  const rows: HTMLTableRowElement[] = [];
  for (const body of Array.from(table.tBodies)) rows.push(...Array.from(body.rows));
  if (table.tFoot) rows.push(...Array.from(table.tFoot.rows));
  for (const row of rows) {
    const cells = Array.from(row.cells);
    // A full-width row (empty state, group heading, expanded detail) stays one block.
    if (cells.length === 1 && cells[0].colSpan >= heads.length) continue;
    if (cells.length !== heads.length || cells.some((c) => c.colSpan > 1 || c.rowSpan > 1)) {
      ok = false;
      break;
    }
  }
  if (!ok) {
    if (table.dataset.cards) delete table.dataset.cards;
    return;
  }
  for (const row of rows) {
    const cells = Array.from(row.cells);
    if (cells.length !== heads.length) continue;
    cells.forEach((c, i) => {
      const name = names[i];
      if (name) {
        if (c.getAttribute('data-label') !== name) c.setAttribute('data-label', name);
      } else if (c.hasAttribute('data-label')) c.removeAttribute('data-label');
    });
  }
  if (table.dataset.cards !== 'auto') table.dataset.cards = 'auto';
}

export function AutoCards() {
  useEffect(() => {
    const mq = window.matchMedia(PHONE);
    let obs: MutationObserver | null = null;
    let raf = 0;

    const run = () => {
      raf = 0;
      const main = document.querySelector('main');
      if (!main) return;
      main.querySelectorAll('table').forEach((t) => {
        try {
          label(t as HTMLTableElement);
        } catch {
          /* a table we cannot read stays a table */
        }
      });
    };
    const schedule = () => {
      if (!raf) raf = window.requestAnimationFrame(run);
    };
    const start = () => {
      stop();
      if (!mq.matches) return;
      run();
      obs = new MutationObserver(schedule);
      // Only structure changes matter; our own attribute writes never re-trigger this.
      obs.observe(document.body, { childList: true, subtree: true });
    };
    const stop = () => {
      obs?.disconnect();
      obs = null;
      if (raf) window.cancelAnimationFrame(raf);
      raf = 0;
    };

    start();
    mq.addEventListener('change', start);
    return () => {
      mq.removeEventListener('change', start);
      stop();
    };
  }, []);
  return null;
}
