'use client';

/** Ticket report, new design: one sentence and the four numbers that matter. */
import type { ReactNode } from 'react';

export function ReportTop({
  total,
  open,
  byAi,
  breached,
  firstReply,
  close,
  slaLine,
}: {
  total: number;
  open: number;
  byAi: number;
  breached: number;
  firstReply: string;
  close: string;
  slaLine: ReactNode;
}) {
  return (
    <>
      <section className="nkx-say">
        <b>
          {total} {total === 1 ? 'ticket' : 'tickets'}, {open} still open.
        </b>
        <p>
          {breached > 0 ? `${breached} went past the time allowed. ` : 'None went past the time allowed. '}
          {byAi > 0 ? `The AI opened ${byAi}. ` : ''}
          {slaLine}
        </p>
      </section>
      <section className="nk-card nkx-nums">
        <div className="nkx-num4">
          <small>First answer, usually</small>
          <b className="nk-code">{firstReply}</b>
        </div>
        <div className="nkx-num4">
          <small>Closed in, usually</small>
          <b className="nk-code">{close}</b>
        </div>
        <div className="nkx-num4">
          <small>Past the time allowed</small>
          <b className={`nk-code${breached > 0 ? ' stop' : ''}`}>{breached}</b>
        </div>
        <div className="nkx-num4">
          <small>Still open</small>
          <b className="nk-code">{open}</b>
        </div>
      </section>
    </>
  );
}
