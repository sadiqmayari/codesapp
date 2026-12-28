'use client';

/**
 * Bots in the new design: the list and the body of the bot form. State,
 * requests and the dialog itself stay in app/(app)/bots/page.tsx and
 * components/bots/bot-form-modal.tsx; these are views only.
 */
import { useEffect, useState } from 'react';
import { Bot as BotIcon, Paperclip, Pencil, Plus, Trash2, Upload, X } from 'lucide-react';
import { apiFetchEnvelope } from '@/lib/api';
import { Switch } from '@/components/ui/switch';
import type {
  Bot,
  BotAction,
  BotActionType,
  BotTriggerType,
  TeamMember,
  Template,
  WebhookEndpoint,
} from '@/lib/crm-types';

const TRIGGER_WORDS: Record<BotTriggerType, string> = {
  contains: 'contains',
  exact: 'is exactly',
  regex: 'matches the pattern',
};

const STEP_TYPES: Array<{ key: BotActionType; label: string }> = [
  { key: 'send_text', label: 'Send a text' },
  { key: 'reply_template', label: 'Reply with a template' },
  { key: 'send_media', label: 'Send a file (photo, video, audio, document)' },
  { key: 'assign_agent', label: 'Assign the chat to a teammate' },
  { key: 'apply_tag', label: 'Tag the contact' },
  { key: 'fire_webhook', label: 'Fire a webhook' },
  { key: 'ai_reply', label: 'Let the AI reply' },
];

function clip(s: string, n: number): string {
  const t = s.trim().replace(/\s+/g, ' ');
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
}

/** One short line per step, for the list. */
function stepLine(a: BotAction): string {
  switch (a.type) {
    case 'send_text':
      return a.message ? `Send “${clip(a.message, 60)}”` : 'Send a text';
    case 'reply_template':
      return 'Reply with a template';
    case 'send_media':
      return a.mediaFilename ? `Send ${clip(a.mediaFilename, 40)}` : 'Send a file';
    case 'assign_agent':
      return 'Assign the chat to a teammate';
    case 'apply_tag':
      return a.tag ? `Tag the contact “${clip(a.tag, 30)}”` : 'Tag the contact';
    case 'fire_webhook':
      return 'Fire a webhook';
    case 'ai_reply':
      return 'Let the AI reply';
    default:
      return String(a.type);
  }
}

/* ---------------------------------------------------------------- list */

export function BotsListNew({
  bots,
  loading,
  onNew,
  onEdit,
  onDelete,
  onToggle,
}: {
  bots: Bot[];
  loading: boolean;
  onNew: () => void;
  onEdit: (b: Bot) => void;
  onDelete: (b: Bot) => void;
  onToggle: (b: Bot) => void;
}) {
  const on = bots.filter((b) => b.status === 'active').length;
  return (
    <div className="nks-tool">
      <header className="nks-tool-h">
        <div className="nks-tool-ht">
          <h1>Bots</h1>
          <p>
            {loading
              ? 'A bot answers when a message has a word you choose.'
              : bots.length === 0
                ? 'A bot answers when a message has a word you choose.'
                : `${on} of ${bots.length} switched on`}
          </p>
        </div>
        <button type="button" className="nks-tool-new" onClick={onNew}>
          <Plus size={18} aria-hidden /> New bot
        </button>
      </header>

      {loading ? (
        <div className="nks-tool-wait" role="status">
          Loading…
        </div>
      ) : bots.length === 0 ? (
        <div className="nks-tool-none">
          <BotIcon size={36} aria-hidden />
          <p>No bots yet.</p>
          <span>Make one to reply to a word such as “price” or “hours”.</span>
        </div>
      ) : (
        <ul className="nks-bots">
          {bots.map((b) => {
            const active = b.status === 'active';
            return (
              <li key={b.id} className="nks-bot" data-on={active ? '1' : '0'}>
                <div className="nks-bot-top">
                  <div className="nks-bot-name">
                    <strong>{b.name}</strong>
                    <span>{active ? 'On' : 'Off'}</span>
                  </div>
                  <Switch
                    checked={active}
                    onChange={() => onToggle(b)}
                    label={`${b.name}: ${active ? 'switch off' : 'switch on'}`}
                  />
                </div>
                <p className="nks-bot-when">
                  When a message {TRIGGER_WORDS[b.trigger_type] ?? b.trigger_type}{' '}
                  <code>{b.keyword}</code>
                </p>
                <ol className="nks-bot-steps">
                  {(b.actions ?? []).map((a, i) => (
                    <li key={i}>
                      <span aria-hidden>{i + 1}</span>
                      <div>{stepLine(a)}</div>
                    </li>
                  ))}
                </ol>
                <div className="nks-bot-acts">
                  <button type="button" onClick={() => onEdit(b)}>
                    <Pencil size={16} aria-hidden /> Edit
                  </button>
                  <button type="button" data-danger="" onClick={() => onDelete(b)}>
                    <Trash2 size={16} aria-hidden /> Delete
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <div className="nks-tool-foot">
        <button type="button" className="nks-tool-new" onClick={onNew}>
          <Plus size={18} aria-hidden /> New bot
        </button>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- form */

export interface BotFormCtl {
  name: string;
  setName: (v: string) => void;
  triggerType: BotTriggerType;
  setTriggerType: (v: BotTriggerType) => void;
  keyword: string;
  setKeyword: (v: string) => void;
  actions: BotAction[];
  /** Replace the type of one step (clears its fields). */
  setType: (i: number, t: BotActionType) => void;
  patchAction: (i: number, patch: Partial<BotAction>) => void;
  addAction: () => void;
  removeAction: (i: number) => void;
  templates: Template[];
  members: TeamMember[];
  uploadingIdx: number | null;
  uploadMedia: (i: number, f: File) => void;
  mediaAccept: string;
  captionable: Set<string>;
}

export function BotFormBodyNew({ ctl }: { ctl: BotFormCtl }) {
  // Own webhook endpoints, so "Fire a webhook" is a pick and not a typed id.
  // Owner/admin only on the server; anybody else keeps the number box.
  const [endpoints, setEndpoints] = useState<WebhookEndpoint[]>([]);
  useEffect(() => {
    let live = true;
    apiFetchEnvelope<WebhookEndpoint[]>('/webhooks/endpoints', {
      params: { page: 1, limit: 100 },
    })
      .then((env) => {
        if (live) setEndpoints(Array.isArray(env.data) ? env.data : []);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);

  const kw = ctl.keyword.trim();
  return (
    <div className="nks-form">
      <label className="nks-f">
        <span>Name</span>
        <input
          className="nks-inp"
          value={ctl.name}
          onChange={(e) => ctl.setName(e.target.value)}
          placeholder="Price list"
        />
      </label>

      <section className="nks-fs">
        <h3>When a message</h3>
        <div className="nk-seg nks-seg3" role="group" aria-label="How the word must match">
          {(
            [
              ['contains', 'Contains'],
              ['exact', 'Is exactly'],
              ['regex', 'Pattern'],
            ] as Array<[BotTriggerType, string]>
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              aria-pressed={ctl.triggerType === k}
              onClick={() => ctl.setTriggerType(k)}
            >
              {label}
            </button>
          ))}
        </div>
        <label className="nks-f">
          <span>{ctl.triggerType === 'regex' ? 'Pattern' : 'Word or phrase'}</span>
          <input
            className="nks-inp"
            value={ctl.keyword}
            onChange={(e) => ctl.setKeyword(e.target.value)}
            placeholder={ctl.triggerType === 'regex' ? '^hi.*' : 'price'}
            autoCapitalize="none"
          />
        </label>
        {kw && (
          <p className="nks-hint">
            Runs when a customer&apos;s message {TRIGGER_WORDS[ctl.triggerType]}{' '}
            <code>{kw}</code>.
          </p>
        )}
      </section>

      <section className="nks-fs">
        <h3>
          Then do this <small>in order, up to 10</small>
        </h3>
        <ol className="nks-steps">
          {ctl.actions.map((a, i) => (
            <li key={i} className="nks-step">
              <span className="nks-step-n" aria-hidden>
                {i + 1}
              </span>
              <div className="nks-step-b">
                <div className="nks-step-top">
                  <select
                    className="nks-inp"
                    aria-label={`Step ${i + 1}`}
                    value={a.type}
                    onChange={(e) => ctl.setType(i, e.target.value as BotActionType)}
                  >
                    {STEP_TYPES.map((t) => (
                      <option key={t.key} value={t.key}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="nks-step-x"
                    aria-label={`Remove step ${i + 1}`}
                    onClick={() => ctl.removeAction(i)}
                  >
                    <X size={18} aria-hidden />
                  </button>
                </div>

                {a.type === 'send_text' && (
                  <textarea
                    className="nks-inp"
                    rows={3}
                    value={a.message ?? ''}
                    onChange={(e) => ctl.patchAction(i, { message: e.target.value })}
                    placeholder="Message text"
                  />
                )}

                {a.type === 'reply_template' && (
                  <select
                    className="nks-inp"
                    aria-label="Template"
                    value={a.templateId ?? ''}
                    onChange={(e) =>
                      ctl.patchAction(i, {
                        templateId: e.target.value ? Number(e.target.value) : undefined,
                      })
                    }
                  >
                    <option value="">Pick a template…</option>
                    {ctl.templates.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} ({t.status})
                      </option>
                    ))}
                  </select>
                )}

                {a.type === 'send_media' && (
                  <>
                    <label className="nks-drop" data-busy={ctl.uploadingIdx === i ? '1' : undefined}>
                      <Upload size={18} aria-hidden />
                      {ctl.uploadingIdx === i
                        ? 'Uploading…'
                        : a.mediaPath
                          ? 'Replace the file'
                          : 'Choose a file'}
                      <input
                        type="file"
                        accept={ctl.mediaAccept}
                        disabled={ctl.uploadingIdx === i}
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) ctl.uploadMedia(i, f);
                          e.target.value = '';
                        }}
                      />
                    </label>
                    {a.mediaPath && (
                      <p className="nks-file">
                        <Paperclip size={14} aria-hidden />
                        <span>{a.mediaFilename || a.mediaPath}</span>
                      </p>
                    )}
                    {a.mediaPath && ctl.captionable.has(a.mediaMime ?? '') && (
                      <input
                        className="nks-inp"
                        value={a.caption ?? ''}
                        onChange={(e) => ctl.patchAction(i, { caption: e.target.value })}
                        placeholder="Caption (optional)"
                      />
                    )}
                    <p className="nks-hint">
                      Photo up to 5 MB, video 16 MB, audio and documents 10 MB. Sent only
                      inside the 24-hour window.
                    </p>
                  </>
                )}

                {a.type === 'assign_agent' &&
                  (ctl.members.length > 0 ? (
                    <select
                      className="nks-inp"
                      aria-label="Teammate"
                      value={a.userId ?? ''}
                      onChange={(e) =>
                        ctl.patchAction(i, {
                          userId: e.target.value ? Number(e.target.value) : undefined,
                        })
                      }
                    >
                      <option value="">Pick a teammate…</option>
                      {ctl.members
                        .filter((m) => m.status === 'active' || m.id === a.userId)
                        .map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name} · {m.role}
                            {m.status !== 'active' ? ` (${m.status})` : ''}
                          </option>
                        ))}
                    </select>
                  ) : (
                    <>
                      <input
                        className="nks-inp"
                        type="number"
                        inputMode="numeric"
                        value={a.userId ?? ''}
                        onChange={(e) =>
                          ctl.patchAction(i, {
                            userId: e.target.value ? Number(e.target.value) : undefined,
                          })
                        }
                        placeholder="Teammate number"
                      />
                      <p className="nks-hint">
                        The team list did not load. Type the teammate&apos;s number.
                      </p>
                    </>
                  ))}

                {a.type === 'apply_tag' && (
                  <input
                    className="nks-inp"
                    value={a.tag ?? ''}
                    onChange={(e) => ctl.patchAction(i, { tag: e.target.value })}
                    placeholder="Tag, such as asked price"
                  />
                )}

                {a.type === 'fire_webhook' &&
                  (endpoints.length > 0 ? (
                    <select
                      className="nks-inp"
                      aria-label="Webhook"
                      value={a.webhookEndpointId ?? ''}
                      onChange={(e) =>
                        ctl.patchAction(i, {
                          webhookEndpointId: e.target.value
                            ? Number(e.target.value)
                            : undefined,
                        })
                      }
                    >
                      <option value="">Pick a webhook…</option>
                      {a.webhookEndpointId &&
                        !endpoints.some((ep) => ep.id === a.webhookEndpointId) && (
                          <option value={a.webhookEndpointId}>
                            Webhook {a.webhookEndpointId}
                          </option>
                        )}
                      {endpoints.map((ep) => (
                        <option key={ep.id} value={ep.id}>
                          {ep.endpoint_url}
                          {ep.status !== 'active' ? ' (off)' : ''}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <>
                      <input
                        className="nks-inp"
                        type="number"
                        inputMode="numeric"
                        value={a.webhookEndpointId ?? ''}
                        onChange={(e) =>
                          ctl.patchAction(i, {
                            webhookEndpointId: e.target.value
                              ? Number(e.target.value)
                              : undefined,
                          })
                        }
                        placeholder="Webhook number"
                      />
                      <p className="nks-hint">
                        Add a webhook under Settings, Webhooks, then pick it here.
                      </p>
                    </>
                  ))}

                {a.type === 'ai_reply' && (
                  <p className="nks-ai-note">
                    The AI writes the reply from your knowledge base and sends it inside the
                    24-hour window. It hands the chat to a person when it is not sure. Needs
                    AI in your plan and switched on in Settings.
                  </p>
                )}
              </div>
            </li>
          ))}
        </ol>
        {ctl.actions.length < 10 && (
          <button type="button" className="nks-add" onClick={ctl.addAction}>
            <Plus size={18} aria-hidden /> Add a step
          </button>
        )}
      </section>
    </div>
  );
}
