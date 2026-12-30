'use client';

import { Copy, Undo2, X } from 'lucide-react';
import { fmtDateTime } from '@/lib/utils';
import { ratio } from '@/lib/format-number';
import type { CampaignNode } from '@/lib/growth';
import { Switch } from '@/components/ui/switch';
import { ACTION_LABEL, describePatch, EVENT_LABEL, GOAL_LABEL, WINDOW_LABEL, type EntityPatch, type OptimizationGoal } from '@/lib/growth-manage';
import { GOALS, WINDOWS, type InspectorVm } from '@/components/growth/manage/use-inspector';

/** New design: one campaign, ad set or ad. Draws from useInspector, the same state the legacy drawer uses. */
export function InspectorNew({ vm, node, breakEven, canEdit, onClose }: { vm: InspectorVm; node: CampaignNode; breakEven: number | null; canEdit: boolean; onClose: () => void }) {
  const { s, form, setForm, fmt, pname, isMeta, currency } = vm;
  const level = node.level === 'adset' ? (isMeta ? 'Ad set' : 'Ad group') : node.level === 'ad' ? 'Ad' : 'Campaign';
  const says = isMeta ? 'Meta' : vm.platform === 'google' ? 'Google' : 'TikTok';
  const num = (v: string) => Number(v.replace(/[^\d.]/g, ''));
  const historyOpen = vm.tab === 'history';

  return (
    <div className="nka-sheet-wrap" aria-modal="true" role="dialog" aria-label={`${node.name} settings`}>
      <button type="button" aria-label="Close" onClick={onClose} className="nka-sheet-back animate-fade-in" />
      <aside className="nka-sheet animate-slide-in-right" data-nka="sheet">
        <header className="nka-sheet-h">
          <div className="nka-row nka-between">
            <div className="nka-grow">
              <div className="nka-lbl">{pname} · {level}</div>
              <h2 className="nka-sheet-t" title={node.name}>{node.name}</h2>
            </div>
            <button type="button" className="nka-ib" aria-label="Close" onClick={onClose}><X size={20} /></button>
          </div>
          {s && form.status && (
            <div className="nka-line" style={{ marginTop: 4 }}>
              <span className="nka-grow">{form.status === 'ACTIVE' ? 'On' : 'Paused'}{form.status !== s.snapshot.status ? ' (not live yet)' : ''}</span>
              <Switch checked={form.status === 'ACTIVE'} disabled={!canEdit} onChange={(v) => setForm((f) => ({ ...f, status: v ? 'ACTIVE' : 'PAUSED' }))} label={`${node.name} on`} />
            </div>
          )}
          <dl className="nka-fig4">
            <div><dt>Spent</dt><dd>{vm.fmtBase(node.spend)}</dd></div>
            <div><dt>Orders</dt><dd>{Math.round(node.orders)}</dd></div>
            <div><dt>{says} says, per rupee</dt><dd>{ratio(node.platformRoas)}</dd></div>
            <div><dt>After returns, per rupee</dt><dd>{ratio(node.expRoas)}</dd></div>
          </dl>
        </header>

        <div className="nka-sheet-b">
          {vm.err && <div className="nka-note nka-stop">{vm.err}</div>}
          {!s && !vm.err && <div className="nk-skel" style={{ height: 220 }} />}

          {s && (
            <>
              <section className="nk-card">
                <div className="nk-card-h"><h2>Name</h2></div>
                <div className="nka-form nka-form1">
                  <label><input aria-label="Name" value={form.name ?? ''} disabled={!canEdit} maxLength={400} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} /></label>
                </div>
              </section>

              {node.level !== 'ad' && (
                <section className="nk-card">
                  <div className="nk-card-h"><h2>Budget</h2></div>
                  {vm.owns ? (
                    <div className="nka-form nka-form1">
                      <label>
                        <span>{currency} {s.budgetType === 'lifetime' ? 'in total' : 'a day'}</span>
                        <input inputMode="decimal" disabled={!canEdit}
                          value={String((s.budgetType === 'lifetime' ? form.lifetimeBudget : form.dailyBudget) ?? '')}
                          onChange={(e) => {
                            const v = num(e.target.value) || undefined;
                            setForm((f) => (s.budgetType === 'lifetime' ? { ...f, lifetimeBudget: v } : { ...f, dailyBudget: v }));
                          }} />
                      </label>
                    </div>
                  ) : (
                    <p className="nka-note">
                      {node.level === 'adset'
                        ? (isMeta ? 'This campaign shares one budget across its ad sets. Change it on the campaign.' : 'The budget is set on the campaign.')
                        : isMeta ? 'Budgets are set on each ad set.' : 'Budgets are set on each ad group.'}
                    </p>
                  )}
                </section>
              )}

              {vm.bidHere && (
                <section className="nk-card">
                  <div className="nk-card-h"><h2>Bidding</h2></div>
                  <div className="nka-opts">
                    {vm.copy.list.map((b) => (
                      <button key={b} type="button" className="nka-opt" disabled={!canEdit} aria-pressed={form.bidStrategy === b} onClick={() => setForm((f) => ({ ...f, bidStrategy: b }))}>
                        <b>{vm.copy.label[b]}</b>
                        <span>{vm.copy.hint[b]}</span>
                      </button>
                    ))}
                  </div>
                  {(form.bidStrategy === 'COST_CAP' || form.bidStrategy === 'LOWEST_COST_WITH_BID_CAP') && (
                    <div className="nka-form nka-form1" style={{ marginTop: 10 }}>
                      <label>
                        <span>{currency} for one result</span>
                        <input inputMode="decimal" placeholder="Amount" disabled={!canEdit} value={String(form.bidAmount ?? '')}
                          onChange={(e) => setForm((f) => ({ ...f, bidAmount: num(e.target.value) || null }))} />
                      </label>
                      {s.stats.platformCpa != null && (
                        <p className="nka-sm nka-muted">
                          Lately one purchase costs <b className="nk-code">{fmt(s.stats.platformCpa)}</b> in {pname}.
                          {form.bidAmount != null && form.bidAmount < s.stats.platformCpa * 0.8 && (
                            <span className="nka-wait"> This low, the ads will show less. About {fmt(s.stats.platformCpa * 0.95)} is realistic.</span>
                          )}
                        </p>
                      )}
                      {isMeta && node.level === 'campaign' && <p className="nka-sm nka-muted">Meta keeps this amount on each ad set. It is set on all {s.childGoals.length}.</p>}
                    </div>
                  )}
                  {form.bidStrategy === 'LOWEST_COST_WITH_MIN_ROAS' && (
                    <div className="nka-form nka-form1" style={{ marginTop: 10 }}>
                      <label>
                        <span>Lowest back per rupee you accept</span>
                        <input inputMode="decimal" placeholder="3.2" disabled={!canEdit} value={String(form.roasFloor ?? '')}
                          onChange={(e) => setForm((f) => ({ ...f, roasFloor: num(e.target.value) || null }))} />
                      </label>
                      {vm.metaBreakEven != null && (
                        <div className="nka-ai">
                          <p className="nka-sm">
                            You break even at {ratio(breakEven)} on delivered orders. {pname} counts placed orders, about {vm.placedFactor!.toFixed(2)} times more, so in {pname}&apos;s numbers you break even at <b>{ratio(vm.metaBreakEven)}</b>.
                          </p>
                          <button type="button" className="nka-btn" style={{ marginTop: 8 }} disabled={!canEdit}
                            onClick={() => setForm((f) => ({ ...f, roasFloor: Math.round(vm.metaBreakEven! * 1.1 * 100) / 100 }))}>
                            Use {ratio(vm.metaBreakEven * 1.1)} (break-even plus 10%)
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </section>
              )}

              {vm.isSet && isMeta && (
                <section className="nk-card">
                  <div className="nk-card-h"><h2>Goal</h2></div>
                  <div className="nka-form nka-form1">
                    <label>
                      <span>What Meta should aim for</span>
                      <select disabled={!canEdit} value={form.optimizationGoal ?? ''} onChange={(e) => setForm((f) => ({ ...f, optimizationGoal: e.target.value as OptimizationGoal }))}>
                        {!form.optimizationGoal && <option value="">Not set</option>}
                        {GOALS.filter((g) => (vm.wa ? g === 'CONVERSATIONS' || g === form.optimizationGoal : g !== 'CONVERSATIONS' || g === form.optimizationGoal)).map((g) => (
                          <option key={g} value={g}>{GOAL_LABEL[g]}</option>
                        ))}
                      </select>
                    </label>
                    {form.optimizationGoal === 'VALUE' && <p className="nka-sm nka-muted">Meta looks for buyers who spend the most. It needs purchase values from your pixel.</p>}
                    {!vm.wa && (form.optimizationGoal === 'OFFSITE_CONVERSIONS' || form.optimizationGoal === 'VALUE') && (
                      <label>
                        <span>The action that counts</span>
                        <select disabled={!canEdit} value={form.conversionEvent ?? 'PURCHASE'} onChange={(e) => setForm((f) => ({ ...f, conversionEvent: e.target.value }))}>
                          {Object.entries(EVENT_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                        </select>
                      </label>
                    )}
                  </div>
                  <div className="nka-lbl" style={{ margin: '12px 0 6px' }}>How long after a click an order still counts</div>
                  <div className="nka-opts one">
                    {WINDOWS.map((w) => (
                      <button key={w} type="button" className="nka-opt" disabled={!canEdit} aria-pressed={form.attributionWindow === w} onClick={() => setForm((f) => ({ ...f, attributionWindow: w }))}>
                        <b>{WINDOW_LABEL[w]}</b>
                      </button>
                    ))}
                  </div>
                  <p className="nka-sm nka-muted" style={{ marginTop: 6 }}>Changing it can restart learning.</p>
                </section>
              )}

              {vm.endHere && (
                <section className="nk-card">
                  <div className="nk-card-h"><h2>Schedule</h2></div>
                  <div className="nka-form nka-form1">
                    <label>
                      <span>End date{s.budgetType === 'lifetime' ? ' (a total budget needs one)' : ' (you can leave it empty)'}</span>
                      <input type="date" disabled={!canEdit} value={form.endTime ? form.endTime.slice(0, 10) : ''}
                        onChange={(e) => setForm((f) => ({ ...f, endTime: e.target.value ? `${e.target.value}T23:59:00Z` : null }))} />
                    </label>
                  </div>
                </section>
              )}

              {!canEdit && (
                <p className="nka-note">You can only look here. {isMeta ? 'The ad account token needs the ads_management permission.' : `CodesApp cannot change this ${pname} account yet.`} See Connections.</p>
              )}
            </>
          )}

          <section className="nk-card">
            <button type="button" className="nka-row nka-between nka-toggle" aria-expanded={historyOpen} onClick={() => vm.setTab(historyOpen ? 'settings' : 'history')}>
              <span className="nka-h">History</span>
              <span className="nka-sm nka-muted">{historyOpen ? 'Hide' : 'Show'}</span>
            </button>
            {historyOpen && (
              vm.log == null ? <div className="nk-skel" style={{ height: 80 }} /> : !vm.log.length ? <p className="nka-sm nka-muted">No changes made from CodesApp yet.</p> : (
                <ul className="nka-list">
                  {vm.log.map((r) => (
                    <li key={r.id} className="nka-item">
                      <div className="nka-row nka-between">
                        <div className="nka-grow">
                          <b className="nka-xname">{ACTION_LABEL[r.action] ?? r.action}</b>
                          <div className="nka-sm nka-muted">{r.userName ?? 'Someone'} · {fmtDateTime(r.createdAt)}</div>
                        </div>
                        {r.undoneAt ? <span className="nka-tag">Undone</span> : r.result === 'failed' ? <span className="nka-tag stop">Failed</span> : null}
                        {r.canUndo && canEdit && <button type="button" className="nka-btn" onClick={() => void vm.undoOne(r.id)}><Undo2 size={16} /> Undo</button>}
                      </div>
                      <div className="nka-change"><b>{describePatch((r.after ?? {}) as EntityPatch, (v) => fmt(v)).join(' · ')}</b></div>
                      {r.error && <div className="nka-sm nka-stop">{r.error}</div>}
                    </li>
                  ))}
                </ul>
              )
            )}
          </section>

          {s && (
            <button type="button" className="nka-btn quiet" onClick={() => void vm.duplicate()} disabled={!canEdit || vm.busy || !vm.canCopy}>
              <Copy size={16} /> {vm.canCopy ? (vm.busy ? 'Copying…' : 'Make a paused copy') : `${pname} cannot copy this from CodesApp`}
            </button>
          )}
        </div>

        <footer className="nka-sheet-f">
          {vm.issues.map((i) => <div key={i} className="nka-sm nka-stop">{i}</div>)}
          {vm.dirty && !vm.issues.length && <div className="nka-sm nka-muted">Will change: {describePatch(vm.diff, (v) => fmt(v)).join(' · ')}</div>}
          <button type="button" className="nka-btn ink" onClick={vm.save} disabled={!canEdit || !vm.dirty || vm.issues.length > 0}>
            {vm.dirty ? 'Add to changes' : 'Nothing changed'}
          </button>
        </footer>
      </aside>
    </div>
  );
}
