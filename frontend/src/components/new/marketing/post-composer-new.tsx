'use client';

/* New-design body and foot of the Facebook and Instagram post dialog
   (components/social/post-composer.tsx keeps the state and the requests). */

import { useRef } from 'react';
import { QuietDayNote } from '@/components/marketing-plan/quiet-day';
import { Check, ImagePlus, Loader2, X } from 'lucide-react';
import { BrandMark } from '@/components/icons/brand-logo';
import {
  IG_CAPTION_MAX,
  IG_HASHTAG_MAX,
  type PostAccount,
  type PostMediaItem,
} from '@/lib/social-posts';

const placeWord = (p: 'facebook' | 'instagram') => (p === 'instagram' ? 'Instagram' : 'Facebook');

export function ComposerBodyNew({
  fromContent,
  contentMediaType,
  accounts,
  isOn,
  onToggle,
  caption,
  onCaption,
  tags,
  anyIg,
  media,
  onRemoveMedia,
  onAddFiles,
  uploading,
  preview,
  onPreview,
  previewAccount,
  firstUrl,
  firstType,
}: {
  /** The file comes from a content piece in Google Drive, not from this dialog. */
  fromContent: boolean;
  contentMediaType: 'image' | 'video' | null;
  accounts: PostAccount[] | null;
  isOn: (a: PostAccount) => boolean;
  onToggle: (a: PostAccount) => void;
  caption: string;
  onCaption: (v: string) => void;
  tags: number;
  anyIg: boolean;
  media: PostMediaItem[];
  onRemoveMedia: (i: number) => void;
  onAddFiles: (files: FileList | null) => void;
  uploading: boolean;
  preview: 'facebook' | 'instagram';
  onPreview: (p: 'facebook' | 'instagram') => void;
  previewAccount: PostAccount | undefined;
  firstUrl: string | null;
  firstType: 'image' | 'video' | null | undefined;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const canAdd = media.length < 10 && !media.some((m) => m.type === 'video');
  const tooManyTags = anyIg && tags > IG_HASHTAG_MAX;
  const tooLong = anyIg && caption.length > IG_CAPTION_MAX;

  return (
    <div className="nkg-comp">
      <div className="nkg-dlg">
        <div className="nkg-field">
          <span>Post to</span>
          {accounts === null ? (
            <p className="nk-muted">Loading your pages</p>
          ) : accounts.length === 0 ? (
            <p className="nkg-note wait">
              No pages are connected. Connect them in Settings, under Facebook and Instagram.
            </p>
          ) : (
            <div className="nkg-accts">
              {accounts.map((a) => {
                const on = isOn(a);
                return (
                  <button
                    key={`${a.metaPageId}:${a.platform}`}
                    type="button"
                    role="checkbox"
                    aria-checked={on}
                    className="nkg-opt"
                    onClick={() => onToggle(a)}
                  >
                    <span className={`nkg-ck sq ${on ? 'on' : ''}`} aria-hidden>
                      <Check size={15} />
                    </span>
                    <BrandMark
                      brand={a.platform === 'instagram' ? 'instagram' : 'facebook'}
                      size="sm"
                      className="!h-6 !w-6 !rounded-md [&>svg]:!h-3.5 [&>svg]:!w-3.5"
                    />
                    <span className="nkg-grow" style={{ minWidth: 0 }}>
                      <b className="nk-cut">{a.name}</b>
                      <small>{placeWord(a.platform)}</small>
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <label className="nkg-field">
          <span>Caption</span>
          <textarea
            className="nkg-inp"
            rows={6}
            value={caption}
            onChange={(e) => onCaption(e.target.value)}
            placeholder="Write your post"
          />
          <span className="nkg-counts">
            <em className={tooManyTags ? 'over' : undefined}>
              {tags} of {IG_HASHTAG_MAX} hashtags{tooManyTags ? ', too many' : ''}
            </em>
            <em className={tooLong ? 'over' : undefined}>
              {caption.length.toLocaleString()} of {IG_CAPTION_MAX.toLocaleString()} letters
              {tooLong ? ', too long' : ''}
            </em>
          </span>
        </label>

        <div className="nkg-field">
          <span>{fromContent ? 'Photo or video' : 'Photos or a video'}</span>
          {fromContent ? (
            <p className="nkg-note">
              The {contentMediaType === 'video' ? 'video' : contentMediaType === 'image' ? 'photo' : 'file'} of this
              piece is taken from Google Drive. You do not need to add it here.
            </p>
          ) : (
            <>
              <div className="nkg-media">
                {media.map((m, i) => (
                  <div key={m.webPath} className="nkg-media-t">
                    {m.type === 'image' ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={m.webPath} alt="" />
                    ) : (
                      <video src={m.webPath} muted />
                    )}
                    <button type="button" onClick={() => onRemoveMedia(i)} aria-label="Take it off">
                      <X size={16} />
                    </button>
                  </div>
                ))}
                {canAdd && (
                  <button
                    type="button"
                    className="nkg-media-add"
                    onClick={() => fileRef.current?.click()}
                    disabled={uploading}
                  >
                    {uploading ? <Loader2 size={20} className="animate-spin" /> : <ImagePlus size={20} />}
                    <span>{uploading ? 'Uploading' : 'Add'}</span>
                  </button>
                )}
              </div>
              <input
                ref={fileRef}
                type="file"
                accept="image/jpeg,image/png,video/mp4,video/quicktime"
                multiple
                hidden
                onChange={(e) => {
                  onAddFiles(e.target.files);
                  e.target.value = '';
                }}
              />
              {media.length > 1 && (
                <p className="nk-muted nk-sm" style={{ marginTop: 6 }}>
                  {media.length} photos. Instagram shows them as a swipe post, Facebook as an album.
                </p>
              )}
            </>
          )}
        </div>
      </div>

      <aside className="nkg-comp-prev">
        <div className="nkg-row">
          <b className="nkg-grow">How it will look</b>
          <div className="nkg-seg3 small" role="radiogroup" aria-label="Show it as">
            {(['facebook', 'instagram'] as const).map((p) => (
              <button key={p} type="button" role="radio" aria-checked={preview === p} onClick={() => onPreview(p)}>
                {placeWord(p)}
              </button>
            ))}
          </div>
        </div>
        <div className="nkg-fbpost">
          <div className="nkg-row" style={{ padding: '10px 12px' }}>
            {previewAccount?.pictureUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={previewAccount.pictureUrl} alt="" className="nkg-fbpost-av" />
            ) : (
              <span className="nkg-fbpost-av" />
            )}
            <span className="nkg-grow" style={{ minWidth: 0 }}>
              <b className="nk-cut" style={{ display: 'block' }}>
                {previewAccount?.name ?? 'Your page'}
              </b>
              <small className="nk-muted">{preview === 'facebook' ? 'Just now' : 'Instagram'}</small>
            </span>
          </div>
          {preview === 'facebook' && caption && <p>{caption}</p>}
          <div className="nkg-fbpost-pic">
            {firstUrl ? (
              firstType === 'video' ? (
                <video src={firstUrl} muted />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={firstUrl} alt="" />
              )
            ) : (
              <span>No photo or video yet</span>
            )}
          </div>
          {preview === 'instagram' && (
            <p>
              <b>{previewAccount?.name?.replace(/^@/, '') ?? 'account'}</b> {caption}
            </p>
          )}
        </div>
        <p className="nk-muted nk-sm">
          Instagram needs a photo or video, up to 2,200 letters and 30 hashtags, and 2 to 10 photos in a swipe post.
          Photos are JPG or PNG. Video is MP4 or MOV, up to 100 MB.
        </p>
      </aside>
    </div>
  );
}

export function ComposerFootNew({
  when,
  onWhen,
  at,
  onAt,
  problems,
  showProblems,
  count,
  busy,
  uploading,
  onGo,
}: {
  when: 'now' | 'schedule';
  onWhen: (w: 'now' | 'schedule') => void;
  at: string;
  onAt: (v: string) => void;
  problems: string[];
  /** Only once the person has started, so an empty dialog is not full of warnings. */
  showProblems: boolean;
  count: number;
  busy: boolean;
  uploading: boolean;
  onGo: () => void;
}) {
  const blocked = problems.length > 0;
  const label = blocked
    ? count === 0
      ? 'Pick where to post first'
      : 'Fix what is missing first'
    : when === 'schedule'
      ? 'Plan this post'
      : `Post now to ${count} ${count === 1 ? 'account' : 'accounts'}`;
  return (
    <div className="nkg-cfoot">
      {blocked && showProblems && (
        <ul className="nkg-note wait nkg-cfoot-miss">
          {problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}
      <div className="nkg-cfoot-when">
        <div className="nkg-seg3" role="radiogroup" aria-label="When">
          {(['now', 'schedule'] as const).map((w) => (
            <button key={w} type="button" role="radio" aria-checked={when === w} onClick={() => onWhen(w)}>
              {w === 'now' ? 'Now' : 'Later'}
            </button>
          ))}
        </div>
        {when === 'schedule' && (
          <input
            type="datetime-local"
            aria-label="Post at"
            className="nkg-inp"
            value={at}
            onChange={(e) => onAt(e.target.value)}
          />
        )}
        {when === 'schedule' && <QuietDayNote at={at} />}
      </div>
      <button
        type="button"
        className={`nkg-btn big ${blocked ? 'miss' : 'go'}`}
        onClick={onGo}
        disabled={busy || uploading || blocked}
      >
        {busy && <Loader2 size={18} className="animate-spin" />}
        <span>{label}</span>
      </button>
    </div>
  );
}
