'use client';

/* New-design bodies for the content board dialogs: where a piece is filed,
   plan pieces, upload a file, campaign or folder. State, requests and the
   dialog shell stay in app/(app)/content/page.tsx; these only draw. */

import { useRef } from 'react';
import { Check, FileUp, Loader2, Paperclip, Plus, X } from 'lucide-react';
import type { Assignee, ContentCollection } from '@/lib/content';

type DestMode = 'none' | 'campaign' | 'folder';

export interface PlanRowNew {
  title: string;
  platform: string;
  caption: string;
  scheduledAt: string;
  deadline: string;
  assigneeId: string;
  format: '' | 'image' | 'video';
  referenceFile: File | null;
}

const roleWord = (r: string) => r.replace(/_/g, ' ');

function fileSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function AssigneeSelectNew({
  assignees,
  value,
  onChange,
}: {
  assignees: Assignee[];
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <select className="nkg-inp" value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">Nobody yet</option>
      {assignees.map((a) => (
        <option key={a.id} value={a.id}>
          {a.name} ({roleWord(a.role)})
        </option>
      ))}
    </select>
  );
}

/* ------------------------------------------------------------- pinned foot */
export function DialogFootNew({
  label,
  missing,
  busy,
  onGo,
  onClose,
}: {
  /** What the main button does. */
  label: string;
  /** What is still missing; shown on the button, which then does nothing. */
  missing: string | null;
  busy: boolean;
  onGo: () => void;
  onClose: () => void;
}) {
  return (
    <>
      <button type="button" className="nkg-btn nkg-dfit" onClick={onClose} disabled={busy}>
        Cancel
      </button>
      <button
        type="button"
        className={`nkg-btn nkg-dgo ${missing ? 'miss' : 'go'}`}
        onClick={onGo}
        disabled={busy || !!missing}
      >
        {busy && <Loader2 size={18} className="animate-spin" />}
        <span>{missing ?? label}</span>
      </button>
    </>
  );
}

/* ---------------------------------------------------------- where it files */
export function DestinationNew({
  mode,
  onMode,
  list,
  value,
  onChange,
  creating,
  onStartCreate,
  onCancelCreate,
  newName,
  onNewName,
  busy,
  onCreate,
  drivePath,
}: {
  mode: DestMode;
  onMode: (m: DestMode) => void;
  list: ContentCollection[];
  value: number | null;
  onChange: (id: number | null) => void;
  creating: boolean;
  onStartCreate: () => void;
  onCancelCreate: () => void;
  newName: string;
  onNewName: (v: string) => void;
  busy: boolean;
  onCreate: () => void;
  drivePath: string;
}) {
  const what = mode === 'folder' ? 'folder' : 'campaign';
  const opt = (m: DestMode, title: string, sub: string) => (
    <button
      type="button"
      role="radio"
      aria-checked={mode === m}
      className="nkg-opt"
      onClick={() => onMode(m)}
    >
      <span className={`nkg-ck ${mode === m ? 'on' : ''}`} aria-hidden>
        <Check size={15} />
      </span>
      <span className="nkg-grow">
        <b>{title}</b>
        <small>{sub}</small>
      </span>
    </button>
  );

  return (
    <div className="nkg-dest">
      <span className="nkg-dlabel" id="nkg-dest-l">
        Where it is kept
      </span>
      <div className="nkg-dest-opts" role="radiogroup" aria-labelledby="nkg-dest-l">
        {opt('none', 'On its own', 'No campaign')}
        {opt('campaign', 'In a campaign', 'Shown together on the board')}
        {opt('folder', 'In a folder', 'Only filed in Drive')}
      </div>

      {mode !== 'none' &&
        (creating ? (
          <div className="nkg-dest-new">
            <input
              autoFocus
              className="nkg-inp"
              value={newName}
              onChange={(e) => onNewName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  onCreate();
                }
              }}
              placeholder={mode === 'folder' ? 'Folder name' : 'Campaign name'}
              aria-label={mode === 'folder' ? 'Folder name' : 'Campaign name'}
            />
            <div className="nkg-row">
              <button
                type="button"
                className="nkg-btn ink nkg-grow"
                onClick={onCreate}
                disabled={busy || !newName.trim()}
              >
                {busy && <Loader2 size={16} className="animate-spin" />}
                <span>Make the {what}</span>
              </button>
              <button type="button" className="nkg-btn" onClick={onCancelCreate} disabled={busy}>
                Back
              </button>
            </div>
          </div>
        ) : (
          <div className="nkg-dest-pick">
            <select
              className="nkg-inp"
              value={value ?? ''}
              onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)}
              aria-label={mode === 'folder' ? 'Folder' : 'Campaign'}
            >
              {list.length === 0 && <option value="">No {what} yet</option>}
              {list.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <button type="button" className="nkg-btn" onClick={onStartCreate}>
              <Plus size={17} /> New {what}
            </button>
          </div>
        ))}

      <p className="nkg-dpath">
        Files go to <b>{drivePath}</b> in Google Drive.
      </p>
    </div>
  );
}

/* ------------------------------------------------------------ a small file */
function RefFileNew({ file, onPick }: { file: File | null; onPick: (f: File | null) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <div>
      <input
        ref={ref}
        type="file"
        accept="image/*,video/*"
        hidden
        onChange={(e) => {
          onPick(e.target.files?.[0] ?? null);
          e.target.value = '';
        }}
      />
      {file ? (
        <div className="nkg-file">
          <Paperclip size={17} aria-hidden />
          <span className="nkg-grow nk-cut" title={file.name}>
            {file.name}
          </span>
          <button type="button" className="nkg-icon" onClick={() => onPick(null)} aria-label="Take the example off">
            <X size={18} />
          </button>
        </div>
      ) : (
        <button type="button" className="nkg-btn full nkg-dash" onClick={() => ref.current?.click()}>
          <Paperclip size={17} /> Add an example
        </button>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------- plan */
const FORMATS: { v: '' | 'image' | 'video'; t: string }[] = [
  { v: '', t: 'Any' },
  { v: 'image', t: 'Photo' },
  { v: 'video', t: 'Video' },
];
const PLACES = ['Instagram', 'TikTok', 'Facebook', 'YouTube', 'WhatsApp'];

export function PlanBodyNew({
  rows,
  onUpdate,
  onAdd,
  onRemove,
  assignees,
  destination,
}: {
  rows: PlanRowNew[];
  onUpdate: (i: number, patch: Partial<PlanRowNew>) => void;
  onAdd: () => void;
  onRemove: (i: number) => void;
  assignees: Assignee[];
  destination: React.ReactNode;
}) {
  return (
    <div className="nkg-dlg">
      <p className="nkg-dsay">
        Plan now, add the file later. Each piece waits on the board until someone uploads it.
      </p>

      <section className="nkg-dcard">{destination}</section>

      {rows.map((r, i) => (
        <section key={i} className="nkg-dcard">
          <div className="nkg-row">
            <b className="nkg-grow">{rows.length > 1 ? `Piece ${i + 1}` : 'The piece'}</b>
            {rows.length > 1 && (
              <button type="button" className="nkg-btn quiet stop" onClick={() => onRemove(i)}>
                Take out
              </button>
            )}
          </div>

          <label className="nkg-field">
            <span>What is it</span>
            <input
              className="nkg-inp"
              value={r.title}
              onChange={(e) => onUpdate(i, { title: e.target.value })}
              placeholder="Unboxing video"
            />
          </label>

          <div className="nkg-field">
            <span id={`nkg-fmt-${i}`}>Photo or video</span>
            <div className="nkg-seg3" role="radiogroup" aria-labelledby={`nkg-fmt-${i}`}>
              {FORMATS.map((f) => (
                <button
                  key={f.v || 'any'}
                  type="button"
                  role="radio"
                  aria-checked={r.format === f.v}
                  onClick={() => onUpdate(i, { format: f.v })}
                >
                  {f.t}
                </button>
              ))}
            </div>
          </div>

          <div className="nkg-field">
            <span>Example to follow, if you have one</span>
            <RefFileNew file={r.referenceFile} onPick={(f) => onUpdate(i, { referenceFile: f })} />
          </div>

          <div className="nkg-two">
            <label className="nkg-field">
              <span>Where it will be posted</span>
              <input
                className="nkg-inp"
                value={r.platform}
                onChange={(e) => onUpdate(i, { platform: e.target.value })}
                list="nkg-content-places"
                placeholder="Instagram"
              />
            </label>
            <label className="nkg-field">
              <span>Who makes it</span>
              <AssigneeSelectNew
                assignees={assignees}
                value={r.assigneeId}
                onChange={(v) => onUpdate(i, { assigneeId: v })}
              />
            </label>
            <label className="nkg-field">
              <span>File due by</span>
              <input
                type="datetime-local"
                className="nkg-inp"
                value={r.deadline}
                onChange={(e) => onUpdate(i, { deadline: e.target.value })}
              />
            </label>
            <label className="nkg-field">
              <span>Post on</span>
              <input
                type="datetime-local"
                className="nkg-inp"
                value={r.scheduledAt}
                onChange={(e) => onUpdate(i, { scheduledAt: e.target.value })}
              />
            </label>
          </div>

          <label className="nkg-field">
            <span>Brief or script</span>
            <textarea
              className="nkg-inp"
              rows={4}
              value={r.caption}
              onChange={(e) => onUpdate(i, { caption: e.target.value })}
              placeholder="Shots, words to say, caption. Line breaks are kept."
            />
          </label>
        </section>
      ))}

      <button type="button" className="nkg-btn full" onClick={onAdd}>
        <Plus size={17} /> Add another piece
      </button>

      <datalist id="nkg-content-places">
        {PLACES.map((p) => (
          <option key={p} value={p} />
        ))}
      </datalist>
    </div>
  );
}

/* ------------------------------------------------------------------ upload */
export function UploadBodyNew({
  file,
  onFile,
  title,
  onTitle,
  caption,
  onCaption,
  scheduledAt,
  onScheduledAt,
  assigneeId,
  onAssignee,
  assignees,
  destination,
}: {
  file: File | null;
  onFile: (f: File | null) => void;
  title: string;
  onTitle: (v: string) => void;
  caption: string;
  onCaption: (v: string) => void;
  scheduledAt: string;
  onScheduledAt: (v: string) => void;
  assigneeId: string;
  onAssignee: (v: string) => void;
  assignees: Assignee[];
  destination: React.ReactNode;
}) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <div className="nkg-dlg">
      <input
        ref={ref}
        type="file"
        accept="image/*,video/*"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0] ?? null;
          if (f) onFile(f);
          e.target.value = '';
        }}
      />
      {file ? (
        <div className="nkg-file big">
          <FileUp size={22} aria-hidden />
          <span className="nkg-grow" style={{ minWidth: 0 }}>
            <b className="nk-cut" style={{ display: 'block' }} title={file.name}>
              {file.name}
            </b>
            <small>
              {file.type.startsWith('video') ? 'Video' : 'Photo'} · {fileSize(file.size)}
            </small>
          </span>
          <button type="button" className="nkg-btn" onClick={() => ref.current?.click()}>
            Change
          </button>
        </div>
      ) : (
        <button type="button" className="nkg-drop" onClick={() => ref.current?.click()}>
          <FileUp size={26} aria-hidden />
          <b>Choose a photo or video</b>
          <small>Up to 150 MB. It is saved in your Google Drive.</small>
        </button>
      )}

      <label className="nkg-field">
        <span>Title</span>
        <input
          className="nkg-inp"
          value={title}
          onChange={(e) => onTitle(e.target.value)}
          placeholder="Eid campaign video"
        />
      </label>

      <section className="nkg-dcard">{destination}</section>

      <label className="nkg-field">
        <span>Caption or notes</span>
        <textarea className="nkg-inp" rows={3} value={caption} onChange={(e) => onCaption(e.target.value)} />
      </label>

      <div className="nkg-two">
        <label className="nkg-field">
          <span>Post on</span>
          <input
            type="datetime-local"
            className="nkg-inp"
            value={scheduledAt}
            onChange={(e) => onScheduledAt(e.target.value)}
          />
        </label>
        <label className="nkg-field">
          <span>Who looks after it</span>
          <AssigneeSelectNew assignees={assignees} value={assigneeId} onChange={onAssignee} />
        </label>
      </div>
    </div>
  );
}

/* ------------------------------------------------------ campaign or folder */
export function CollectionBodyNew({
  kind,
  editing,
  name,
  onName,
  color,
  onColor,
  colors,
  launchDate,
  onLaunchDate,
  description,
  onDescription,
  drivePath,
}: {
  kind: 'campaign' | 'folder';
  editing: boolean;
  name: string;
  onName: (v: string) => void;
  color: string;
  onColor: (c: string) => void;
  colors: string[];
  launchDate: string;
  onLaunchDate: (v: string) => void;
  description: string;
  onDescription: (v: string) => void;
  drivePath: string;
}) {
  return (
    <div className="nkg-dlg">
      <label className="nkg-field">
        <span>Name</span>
        <input
          autoFocus
          className="nkg-inp"
          value={name}
          onChange={(e) => onName(e.target.value)}
          placeholder={kind === 'folder' ? 'Evergreen' : 'Eid edit'}
        />
      </label>

      {kind === 'campaign' && (
        <>
          <div className="nkg-field">
            <span id="nkg-col-l">Colour on the board</span>
            <div className="nkg-swatches" role="radiogroup" aria-labelledby="nkg-col-l">
              {colors.map((c, i) => (
                <button
                  key={c}
                  type="button"
                  role="radio"
                  aria-checked={color === c}
                  aria-label={`Colour ${i + 1}`}
                  onClick={() => onColor(c)}
                >
                  <i style={{ background: c }}>{color === c && <Check size={16} />}</i>
                </button>
              ))}
            </div>
          </div>
          <label className="nkg-field">
            <span>Starts on</span>
            <input
              type="datetime-local"
              className="nkg-inp"
              value={launchDate}
              onChange={(e) => onLaunchDate(e.target.value)}
            />
          </label>
        </>
      )}

      <label className="nkg-field">
        <span>What it is for</span>
        <textarea
          className="nkg-inp"
          rows={2}
          value={description}
          onChange={(e) => onDescription(e.target.value)}
        />
      </label>

      <p className="nkg-dpath">
        {editing ? 'Its files are kept in Google Drive at ' : 'A folder is made in Google Drive at '}
        <b>{drivePath}</b>.
        {kind === 'campaign'
          ? ' Pieces planned in it show together on the board.'
          : ' Pieces can be filed in it when you plan or upload.'}
      </p>
    </div>
  );
}
