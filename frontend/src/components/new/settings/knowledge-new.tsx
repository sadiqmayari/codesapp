'use client';

/**
 * Knowledge base dialogs in the new design. The entry and website dialogs keep
 * their Modal, buttons and handlers in components/settings/knowledge.tsx and
 * only swap the body; upload and "test a question" get a dialog of their own
 * that calls the same handlers.
 */
import { useEffect, useRef, useState } from 'react';
import { FileText, Globe, Search, Upload } from 'lucide-react';
import { Modal } from '@/components/ui/modal';
import { Switch } from '@/components/ui/switch';

const MAX_TEXT = 20000;
const ACCEPT = '.pdf,.txt,.md,.csv,application/pdf,text/plain,text/csv,text/markdown';

function size(bytes: number): string {
  if (bytes >= 1048576) return `${(bytes / 1048576).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} bytes`;
}

function Working({ label }: { label: string }) {
  return (
    <div className="nks-working" role="status">
      <span>{label}</span>
      <i aria-hidden />
    </div>
  );
}

/* ---------------------------------------------------------------- entry */

export function KbEntryBodyNew({
  title,
  setTitle,
  content,
  setContent,
  enabled,
  onToggle,
}: {
  title: string;
  setTitle: (v: string) => void;
  content: string;
  setContent: (v: string) => void;
  /** null while adding a new entry (it starts switched on). */
  enabled: boolean | null;
  onToggle: () => void;
}) {
  const [on, setOn] = useState(enabled ?? true);
  const near = content.length > MAX_TEXT * 0.9;
  return (
    <div className="nks-form nks-kb">
      <label className="nks-f">
        <span>Title</span>
        <input
          className="nks-inp"
          value={title}
          maxLength={200}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Return policy"
        />
      </label>
      <label className="nks-f">
        <span>What the AI should know</span>
        <textarea
          className="nks-inp nks-kb-text"
          rows={10}
          maxLength={MAX_TEXT}
          value={content}
          onChange={(e) => setContent(e.target.value)}
          placeholder="Write the facts in plain sentences. One subject for each entry works best."
        />
        <em className="nks-count" data-near={near ? '' : undefined}>
          {content.length.toLocaleString()} of {MAX_TEXT.toLocaleString()} letters
        </em>
      </label>
      {enabled !== null && (
        <div className="nks-onoff">
          <div>
            <strong>Use this entry</strong>
            <span>{on ? 'On: the AI reads it' : 'Off: the AI skips it'}</span>
          </div>
          <Switch
            checked={on}
            onChange={(v) => {
              setOn(v);
              onToggle();
            }}
            label="Use this entry"
          />
        </div>
      )}
    </div>
  );
}

/* -------------------------------------------------------------- website */

export function KbImportBodyNew({
  url,
  setUrl,
  importing,
}: {
  url: string;
  setUrl: (v: string) => void;
  importing: boolean;
}) {
  const bad = url.trim().length > 0 && !/^https?:\/\//i.test(url.trim());
  return (
    <div className="nks-form nks-kb">
      <div className="nks-kb-tile">
        <Globe size={22} aria-hidden />
        <p>
          <strong>One page, or a whole sitemap</strong>
          <span>A sitemap.xml brings up to 25 pages. Each page becomes an entry you can edit or switch off.</span>
        </p>
      </div>
      <label className="nks-f">
        <span>Address</span>
        <input
          className="nks-inp"
          type="url"
          inputMode="url"
          autoCapitalize="none"
          value={url}
          disabled={importing}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://yourshop.com/pages/faq"
          aria-invalid={bad || undefined}
        />
        {bad && <em className="nks-err">Start the address with https://</em>}
      </label>
      {importing && <Working label="Reading the pages. This can take a minute." />}
    </div>
  );
}

/* --------------------------------------------------------------- upload */

export function KbUploadDialogNew({
  open,
  onClose,
  importing,
  onUpload,
}: {
  open: boolean;
  onClose: () => void;
  importing: boolean;
  onUpload: (file: File) => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const sent = useRef(false);
  // The handler reports the result itself (a notice); close once it is done.
  useEffect(() => {
    if (sent.current && !importing) {
      sent.current = false;
      setFile(null);
      onClose();
    }
  }, [importing, onClose]);
  useEffect(() => {
    if (!open) setFile(null);
  }, [open]);

  return (
    <Modal
      open={open}
      onClose={() => !importing && onClose()}
      title="Upload a file"
      footer={
        <>
          <button type="button" className="nks-foot-quiet" disabled={importing} onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="nks-foot-go"
            disabled={!file || importing}
            onClick={() => {
              if (!file) return;
              sent.current = true;
              onUpload(file);
            }}
          >
            <Upload size={16} aria-hidden /> {importing ? 'Uploading…' : 'Upload'}
          </button>
        </>
      }
    >
      <div className="nks-form nks-kb">
        {file ? (
          <div className="nks-kb-tile" data-file="">
            <FileText size={22} aria-hidden />
            <p>
              <strong>{file.name}</strong>
              <span>{size(file.size)}</span>
            </p>
          </div>
        ) : null}
        <label className="nks-drop" data-busy={importing ? '1' : undefined}>
          <Upload size={18} aria-hidden />
          {file ? 'Choose another file' : 'Choose a file'}
          <input
            type="file"
            accept={ACCEPT}
            disabled={importing}
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) setFile(f);
              e.target.value = '';
            }}
          />
        </label>
        <p className="nks-hint">PDF, text or CSV. The text inside becomes one entry you can edit.</p>
        {importing && <Working label="Reading the file." />}
      </div>
    </Modal>
  );
}

/* ----------------------------------------------------------------- test */

export interface KbHit {
  title: string;
  sourceType: string;
  score: number;
  preview: string;
}

const SOURCE_WORDS: Record<string, string> = {
  manual: 'Your entry',
  product: 'Product',
  policy: 'Store policy',
};

export function KbTestDialogNew({
  open,
  onClose,
  question,
  setQuestion,
  testing,
  hits,
  onTest,
}: {
  open: boolean;
  onClose: () => void;
  question: string;
  setQuestion: (v: string) => void;
  testing: boolean;
  hits: KbHit[] | null;
  onTest: () => void;
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Test a question"
      size="lg"
      footer={
        <>
          <button type="button" className="nks-foot-quiet" onClick={onClose}>
            Close
          </button>
          <button type="button" className="nks-foot-go" disabled={testing || !question.trim()} onClick={onTest}>
            <Search size={16} aria-hidden /> {testing ? 'Looking…' : 'Test'}
          </button>
        </>
      }
    >
      <form
        className="nks-form nks-kb"
        onSubmit={(e) => {
          e.preventDefault();
          onTest();
        }}
      >
        <label className="nks-f">
          <span>A question a customer might ask</span>
          <textarea
            className="nks-inp"
            rows={2}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="What is your return policy?"
          />
        </label>
        {testing && <Working label="Finding what the AI would read." />}
        {!testing && hits && hits.length === 0 && (
          <p className="nks-kb-none">Nothing fits this question. Add an entry that answers it.</p>
        )}
        {!testing && hits && hits.length > 0 && (
          <>
            <p className="nks-hint">The AI would read these {hits.length} parts, best match first.</p>
            <ol className="nks-hits">
              {hits.map((h, i) => (
                <li key={i}>
                  <div className="nks-hit-h">
                    <strong>{h.title}</strong>
                    <span>
                      {SOURCE_WORDS[h.sourceType] ?? h.sourceType} · match {Math.round(Math.min(1, Math.max(0, h.score)) * 100)}%
                    </span>
                  </div>
                  <p>{h.preview}</p>
                </li>
              ))}
            </ol>
          </>
        )}
      </form>
    </Modal>
  );
}
