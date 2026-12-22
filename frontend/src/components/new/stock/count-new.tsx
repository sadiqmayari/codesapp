'use client';

/**
 * One count, new design: scan first, the last scanned product with a big
 * stepper, then a second step that shows only the differences before a
 * manager saves them. The page keeps the scan queue, saves and dialogs.
 */
import { useState, type ReactNode } from 'react';
import { Minus, Plus } from 'lucide-react';
import type { CountDetail } from '@/lib/inventory-ops';
import { money } from '@/components/inventory/shared';
import { Dots, Word } from './stock-parts';

type Line = CountDetail['lines'][number];

export function Stepper({
  value,
  onChange,
  label,
  big,
  disabled,
  max,
}: {
  value: number;
  onChange: (n: number) => void;
  label: string;
  big?: boolean;
  disabled?: boolean;
  max?: number;
}) {
  return (
    <span className={`nkx-step${big ? ' big' : ''}`} role="group" aria-label={label}>
      <button type="button" aria-label="One less" disabled={disabled || value <= 0} onClick={() => onChange(Math.max(0, value - 1))}>
        <Minus size={big ? 26 : 20} aria-hidden="true" />
      </button>
      <b className="nk-code" aria-live="polite">{value}</b>
      <button type="button" aria-label="One more" disabled={disabled || (max != null && value >= max)} onClick={() => onChange(value + 1)}>
        <Plus size={big ? 26 : 20} aria-hidden="true" />
      </button>
    </span>
  );
}

const diffWord = (v: number | null, counted: number | null) =>
  v == null || counted == null ? null : v === 0 ? <Word tone="go">Matches</Word> : v < 0 ? <Word tone="stop">{v} missing</Word> : <Word tone="move">+{v} found</Word>;

export function CountNew({
  c,
  open,
  opening,
  canManage,
  flashItemId,
  changes,
  varianceUnits,
  varianceValue,
  openingValue,
  onSet,
  countedInput,
  costInput,
  expiryInput,
  onApply,
}: {
  c: CountDetail;
  open: boolean;
  opening: boolean;
  canManage: boolean;
  flashItemId?: number;
  changes: number;
  varianceUnits: number;
  varianceValue: number;
  openingValue: number;
  onSet: (l: Line, n: number) => void;
  countedInput: (l: Line) => ReactNode;
  costInput: (l: Line) => ReactNode;
  expiryInput: (l: Line) => ReactNode;
  onApply: () => void;
}) {
  const [step, setStep] = useState<'count' | 'review'>(open ? 'count' : 'review');
  const counted = c.lines.filter((l) => l.counted != null);
  const left = c.lines.length - counted.length;
  const last = flashItemId != null ? c.lines.find((l) => l.itemId === flashItemId) : undefined;
  const seesDiff = c.lines.some((l) => l.variance != null);
  const diffs = opening ? counted : counted.filter((l) => l.variance);
  const noCost = opening ? counted.filter((l) => l.unitCost == null).length : 0;

  return (
    <div className="nk-stack">
      <section className="nk-card">
        <Dots done={counted.length} of={c.lines.length} label={`${counted.length} of ${c.lines.length} products counted`} />
        {open && (
          <div className="nk-seg nkx-seg2" role="group" aria-label="Step">
            <button type="button" aria-pressed={step === 'count'} onClick={() => setStep('count')}>
              1. Count
            </button>
            <button type="button" aria-pressed={step === 'review'} onClick={() => setStep('review')}>
              2. Check differences
            </button>
          </div>
        )}
      </section>

      {step === 'count' && open && last && (
        <section className="nk-card nkx-last">
          <small>Just scanned</small>
          <b>{last.title}</b>
          <span className="nk-muted nk-sm">{[last.sku, last.shelf ? `Shelf ${last.shelf}` : ''].filter(Boolean).join(' · ')}</span>
          <Stepper big value={last.counted ?? 0} onChange={(n) => onSet(last, n)} label={`Counted for ${last.title}`} />
        </section>
      )}

      {step === 'count' && (
        <ul className="nkx-lines">
          {c.lines.map((l) => (
            <li key={l.itemId} className="nk-card" data-on={flashItemId === l.itemId ? '' : undefined}>
              <div className="nkx-line-h">
                <span>
                  <b>{l.title}</b>
                  <small>{[l.sku, l.shelf ? `Shelf ${l.shelf}` : ''].filter(Boolean).join(' · ')}</small>
                </span>
                {open ? (
                  l.counted == null ? (
                    <button type="button" className="nkx-btn" onClick={() => onSet(l, 0)}>
                      None here
                    </button>
                  ) : (
                    <Stepper value={l.counted} onChange={(n) => onSet(l, n)} label={`Counted for ${l.title}`} />
                  )
                ) : (
                  <b className="nk-code nkx-num">{l.counted ?? ''}</b>
                )}
              </div>
              {open && (
                <div className="nkx-line-f">
                  <label>
                    Type the number
                    {countedInput(l)}
                  </label>
                  {opening && canManage && (
                    <label>
                      Cost of one
                      {costInput(l)}
                    </label>
                  )}
                  {opening && (
                    <label>
                      Use by (optional)
                      {expiryInput(l)}
                    </label>
                  )}
                </div>
              )}
              {!opening && l.counted == null && <Word tone="wait">Not counted yet</Word>}
            </li>
          ))}
          {!c.lines.length && <li className="nk-card nk-empty">Scan the first product to start.</li>}
        </ul>
      )}

      {step === 'review' && (
        <>
          <section className="nkx-say">
            <b>
              {opening
                ? `${counted.length} ${counted.length === 1 ? 'product gets' : 'products get'} a starting stock.`
                : !seesDiff
                  ? 'A manager checks the differences.'
                  : diffs.length === 0
                    ? 'Everything counted matches.'
                    : `${diffs.length} ${diffs.length === 1 ? 'product differs' : 'products differ'}.`}
            </b>
            <p>
              {opening
                ? `${canManage ? `Worth ${money(openingValue)} at the costs entered. ` : ''}${noCost ? `${noCost} still without a cost. ` : ''}`
                : seesDiff
                  ? `${varianceUnits > 0 ? '+' : ''}${varianceUnits} pieces in all${canManage ? `, ${money(varianceValue)} at cost` : ''}. `
                  : ''}
              {left > 0 ? `${left} not counted, they stay as they are.` : ''}
            </p>
          </section>
          {seesDiff || opening ? (
            <section className="nk-card nk-flush">
              {diffs.map((l) => (
                <div key={l.itemId} className="nk-li nkx-diff">
                  <span className="grow">
                    <b>{l.title}</b>
                    <small>
                      {opening
                        ? `${l.counted} counted${canManage ? (l.unitCost == null ? ', no cost yet' : `, ${money(l.unitCost)} each`) : ''}`
                        : `Expected ${l.expected ?? 'hidden'}, counted ${l.counted}`}
                    </small>
                  </span>
                  {!opening && diffWord(l.variance, l.counted)}
                </div>
              ))}
              {diffs.length === 0 && <p className="nk-empty">Nothing to change.</p>}
            </section>
          ) : null}
          {open && canManage && (
            <div className="nkx-foot">
              <button type="button" className="nk-btn" disabled={!counted.length} onClick={onApply}>
                {opening ? `Start stock for ${changes} ${changes === 1 ? 'product' : 'products'}` : `Save ${changes} ${changes === 1 ? 'change' : 'changes'}`}
              </button>
            </div>
          )}
        </>
      )}

      {step === 'count' && open && (
        <div className="nkx-foot">
          <button type="button" className="nk-btn" onClick={() => setStep('review')}>
            Check differences
          </button>
        </div>
      )}
    </div>
  );
}
