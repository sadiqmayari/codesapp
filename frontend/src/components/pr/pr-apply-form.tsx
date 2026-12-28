'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { TextField } from '@/components/outside/auth';
import { OuSlip } from '@/components/outside/frame';
import '@/components/outside/pages.css';

interface FormInfo {
  campaignName: string;
  intro: string | null;
  terms: string | null;
  companyName: string;
  logoUrl: string | null;
  allowedCountries?: { iso: string; name: string; dial: string | null }[];
  /** Why the campaign can't take applications now (closed / full), else null. */
  closed?: string | null;
}

/** Step 2 after submit: the code the creator sends on WhatsApp. */
interface Verify {
  code: string;
  waNumber: string | null;
  waLink: string | null;
  expiresInHours: number;
}

type State = 'loading' | 'ready' | 'notfound' | 'done';

const VIDEO_TYPES = [
  'UGC content',
  'Faceless content',
  'Content with face',
  'Product review',
  'Unboxing',
  'Lifestyle / Vlog',
  'Health & wellness tips',
  'Educational',
  'Funny / Skits',
  'Voiceover',
  'Before & After',
  'Other',
];

const emptyForm = {
  influencerName: '',
  email: '',
  phone: '',
  instagram: '',
  tiktok: '',
  followersText: '',
  category: '',
  about: '',
  videoTypes: [] as string[],
  whyCollaborate: '',
  contentPlan: '',
  videosCount: '',
  productPreference: '',
  addrName: '',
  addrNumber: '',
  addrHouse: '',
  addrStreet: '',
  addrLandmark: '',
  addrCity: '',
  phoneCountry: '',
  website: '', // honeypot — hidden from people
  adsConsent: false,
  termsConsent: false,
};

/**
 * Public influencer application form. `apiPath` is the public endpoint. Imports
 * no authed code — safe to render on the public subdomain.
 */
export function PrApplyForm({ apiPath }: { apiPath: string }) {
  const [state, setState] = useState<State>('loading');
  const [info, setInfo] = useState<FormInfo | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState({ ...emptyForm });
  const [verify, setVerify] = useState<Verify | null>(null);
  const openedAt = useRef(Date.now());
  const set = (patch: Partial<typeof emptyForm>) => setForm((f) => ({ ...f, ...patch }));

  const base = () => (typeof window !== 'undefined' ? window.location.origin : '');

  const load = useCallback(async () => {
    try {
      const res = await fetch(`${base()}${apiPath}`);
      if (!res.ok) return setState('notfound');
      const body = await res.json();
      const data: FormInfo = body?.data ?? body;
      setInfo(data);
      setForm((f) => ({ ...f, phoneCountry: f.phoneCountry || data.allowedCountries?.[0]?.iso || '' }));
      setState('ready');
    } catch {
      setState('notfound');
    }
  }, [apiPath]);

  useEffect(() => {
    load();
  }, [load]);

  const toggleVideoType = (t: string) =>
    set({
      videoTypes: form.videoTypes.includes(t)
        ? form.videoTypes.filter((x) => x !== t)
        : [...form.videoTypes, t],
    });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const required: [boolean, string][] = [
      [!!form.influencerName.trim(), 'Please enter your full name.'],
      [!!form.email.trim(), 'Please enter your email.'],
      [!!form.phone.trim(), 'Please enter your WhatsApp number.'],
      [!!form.instagram.trim(), 'Please paste your Instagram profile link.'],
      [!!form.followersText.trim(), 'Please enter your follower count.'],
      [!!form.category, 'Please select a category.'],
      [!!form.about.trim(), 'Please tell us about your content.'],
      [form.videoTypes.length > 0, 'Please select at least one video type.'],
      [!!form.whyCollaborate.trim(), 'Please tell us why you want to collaborate.'],
      [!!form.contentPlan.trim(), 'Please describe how you will create the videos.'],
      [!!form.videosCount, 'Please choose how many videos you can create.'],
      [!!form.addrName.trim(), 'Delivery: recipient name is required.'],
      [!!form.addrNumber.trim(), 'Delivery: phone number is required.'],
      [!!form.addrHouse.trim(), 'Delivery: house/flat/plot no. is required.'],
      [!!form.addrStreet.trim(), 'Delivery: apartment/street/neighbourhood is required.'],
      [!!form.addrCity.trim(), 'Delivery: city is required.'],
      [form.adsConsent, 'You must give lifetime ads access to continue.'],
      [form.termsConsent, 'You must accept the terms and conditions.'],
    ];
    const fail = required.find(([ok]) => !ok);
    if (fail) return setError(fail[1]);

    setSubmitting(true);
    try {
      const payload = {
        influencerName: form.influencerName.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        phoneCountry: form.phoneCountry || undefined,
        instagram: form.instagram.trim(),
        tiktok: form.tiktok.trim() || undefined,
        followersText: form.followersText.trim(),
        category: form.category,
        about: form.about.trim(),
        videoTypes: form.videoTypes,
        whyCollaborate: form.whyCollaborate.trim(),
        contentPlan: form.contentPlan.trim(),
        videosCount: form.videosCount,
        productPreference: form.productPreference.trim() || undefined,
        address: {
          name: form.addrName.trim(),
          number: form.addrNumber.trim(),
          house: form.addrHouse.trim(),
          street: form.addrStreet.trim(),
          landmark: form.addrLandmark.trim() || undefined,
          city: form.addrCity.trim(),
        },
        adsConsent: form.adsConsent,
        termsConsent: form.termsConsent,
        website: form.website || undefined,
        startedAt: openedAt.current,
      };
      const res = await fetch(`${base()}${apiPath}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        // The server says what is wrong (country, duplicate, closed, too many tries).
        const msg = Array.isArray(body?.message) ? body.message[0] : body?.message;
        setError(
          typeof msg === 'string' && msg
            ? msg
            : 'Something went wrong. Please check your answers and try again.',
        );
        setSubmitting(false);
        return;
      }
      const data = body?.data ?? body;
      setVerify(data?.verify ?? null);
      setState('done');
    } catch {
      setError('Something went wrong. Please try again.');
      setSubmitting(false);
    }
  };

  if (state === 'loading') {
    return <div className="ou ou-desk ou-wait" role="status" aria-label="Loading"><i /></div>;
  }
  if (state === 'notfound') {
    return <Shell><h1>This link is not open</h1><p className="ou-sub">The application link is wrong or has been closed. Ask the brand for a new one.</p></Shell>;
  }
  const brand = info?.companyName || 'the brand';
  if (state === 'done') {
    return (
      <Shell logo={info?.logoUrl} company={info?.companyName}>
        {verify ? (
          <>
            <h1>One last step</h1>
            <p className="ou-sub">
              Send this code from <b>your own WhatsApp number</b> to {brand}. Your application only reaches the team after we get it.
            </p>
            <div className="ou-codeslip">
              <OuSlip
                stub={
                  verify.waLink ? (
                    <a href={verify.waLink} target="_blank" rel="noopener noreferrer" className="ou-btn go full">Send the code on WhatsApp</a>
                  ) : (
                    <span className="ou-mut">Send it to +{verify.waNumber}</span>
                  )
                }
              >
                <span className="ou-mut">Your code</span>
                <b className="ou-code">{verify.code}</b>
              </OuSlip>
            </div>
            <p className="ou-mut">
              {verify.waNumber && verify.waLink ? `Or send it yourself to +${verify.waNumber}. ` : ''}
              It works for {verify.expiresInHours} hours. We reply on WhatsApp to confirm.
            </p>
          </>
        ) : (
          <><h1>Thank you</h1><p className="ou-sub">Your application is in. {brand === 'the brand' ? 'The brand' : brand} will contact you if you are selected.</p></>
        )}
      </Shell>
    );
  }

  if (info?.closed) {
    return <Shell logo={info.logoUrl} company={info.companyName}><h1>{info.campaignName}</h1><p className="ou-sub">{info.closed}</p></Shell>;
  }

  const countries = info?.allowedCountries ?? [];
  const dial = countries.find((c) => c.iso === form.phoneCountry)?.dial;
  const text = (key: Text, label: string, more: Partial<React.ComponentProps<typeof TextField>> = {}) => (
    <TextField id={`pr-${key}`} label={label} value={form[key]} onChange={(e) => set({ [key]: e.target.value })} {...more} />
  );
  const long = (key: Text, label: string, hint?: string) => (
    <div className="ou-fld">
      <label htmlFor={`pr-${key}`}>{label}</label>
      <div className="ou-inp"><textarea id={`pr-${key}`} rows={3} value={form[key]} onChange={(e) => set({ [key]: e.target.value })} /></div>
      {hint ? <p className="ou-hint">{hint}</p> : null}
    </div>
  );

  return (
    <Shell logo={info?.logoUrl} company={info?.companyName}>
      <h1>{info?.campaignName}</h1>
      {info?.intro && <p className="ou-sub ou-lines">{info.intro}</p>}
      {countries.length > 0 && (
        <p className="ou-note">Open to creators in {countries.map((c) => c.name).join(', ')}. At the end you confirm with a code on WhatsApp.</p>
      )}

      <form onSubmit={submit}>
        <Section title="About you">
          {text('influencerName', 'Full name', { autoComplete: 'name' })}
          {text('email', 'Email', { type: 'email', autoComplete: 'email' })}
          <div className="ou-fld">
            <label htmlFor="pr-phone">WhatsApp number</label>
            <div className="ou-inp">
              {countries.length > 1 ? (
                <span className="ou-dial">
                  <select value={form.phoneCountry} onChange={(e) => set({ phoneCountry: e.target.value })} aria-label="Country">
                    {countries.map((c) => <option key={c.iso} value={c.iso}>{c.iso} {c.dial ? `+${c.dial}` : ''}</option>)}
                  </select>
                  <ChevronDown size={16} aria-hidden="true" />
                </span>
              ) : dial ? <span className="ou-dial">+{dial}</span> : null}
              <input id="pr-phone" type="tel" autoComplete="tel" value={form.phone} onChange={(e) => set({ phone: e.target.value })} />
            </div>
          </div>
          <Pick label="Category" name="category" options={[['Male', 'Male'], ['Female', 'Female'], ['Kids', 'Kids']]} value={form.category} onChange={(v) => set({ category: v })} />
        </Section>

        <Section title="Your content">
          {text('instagram', 'Instagram profile link', { placeholder: 'https://instagram.com/…', inputMode: 'url', hint: 'Paste the link, not just the handle.' })}
          {text('tiktok', 'TikTok or YouTube link (optional)', { inputMode: 'url' })}
          {text('followersText', 'Followers', { placeholder: '25K' })}
          {long('about', 'Who are you and what kind of content do you create?')}
          <fieldset className="ou-pickset">
            <legend>What kind of videos do you make? Pick all that fit.</legend>
            <div>
              {VIDEO_TYPES.map((t) => (
                <label key={t}><input type="checkbox" checked={form.videoTypes.includes(t)} onChange={() => toggleVideoType(t)} /><span>{t}</span></label>
              ))}
            </div>
          </fieldset>
        </Section>

        <Section title="Working together">
          {long('whyCollaborate', 'Why do you want to work with us?')}
          {long('contentPlan', 'How will you make the videos?', 'An idea, or a link to a sample video.')}
          <Pick label="How many videos can you make comfortably?" name="videosCount" options={[['2', '2 videos'], ['3', '3 videos']]} value={form.videosCount} onChange={(v) => set({ videosCount: v })} />
          {text('productPreference', 'Product you prefer (optional)')}
        </Section>

        <Section title="Where to send the parcel" note="Used only if your application is approved.">
          {text('addrName', 'Recipient name')}
          {text('addrNumber', 'Phone number', { type: 'tel' })}
          {text('addrHouse', 'House, flat or plot number')}
          {text('addrStreet', 'Street and area')}
          {text('addrLandmark', 'Famous place nearby (optional)')}
          {text('addrCity', 'City')}
        </Section>

        <Section title="Agreement">
          <label className="ou-terms">
            <input type="checkbox" checked={form.adsConsent} onChange={(e) => set({ adsConsent: e.target.checked })} />
            <span>I give {brand} <b>lifetime access</b> to run ads on the content I create for this collaboration.</span>
          </label>
          {info?.terms && <div className="ou-smallprint ou-lines" tabIndex={0} role="region" aria-label="Terms and conditions">{info.terms}</div>}
          <label className="ou-terms">
            <input type="checkbox" checked={form.termsConsent} onChange={(e) => set({ termsConsent: e.target.checked })} />
            <span>I have carefully reviewed and accept all the terms and conditions.</span>
          </label>
        </Section>

        {/* Honeypot: hidden from people, bots fill it. */}
        <div aria-hidden="true" style={{ position: 'absolute', left: '-9999px', width: 1, height: 1, overflow: 'hidden' }}>
          <label>
            Website
            <input tabIndex={-1} autoComplete="off" value={form.website} onChange={(e) => set({ website: e.target.value })} />
          </label>
        </div>

        {error && <p role="alert" className="ou-note stop">{error}</p>}
        <button type="submit" disabled={submitting} className="ou-btn go full">{submitting ? 'Sending…' : 'Continue'}</button>
      </form>
    </Shell>
  );
}

type Text = { [K in keyof typeof emptyForm]: (typeof emptyForm)[K] extends string ? K : never }[keyof typeof emptyForm];

/** The brand's own page: its logo and name on top, nothing of CodesApp. */
function Shell({ children, logo, company }: { children: React.ReactNode; logo?: string | null; company?: string }) {
  return (
    <div className="ou ou-pr">
      {company || logo ? (
        <header className="ou-top">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {logo ? <img src={logo} alt="" /> : null}
          {company ? <b>{company}</b> : null}
        </header>
      ) : null}
      <main className="ou-form">{children}</main>
    </div>
  );
}

function Section({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section className="ou-part2">
      <div><h2>{title}</h2>{note ? <p className="ou-mut">{note}</p> : null}</div>
      {children}
    </section>
  );
}

function Pick({ label, name, options, value, onChange }: { label: string; name: string; options: Array<[string, string]>; value: string; onChange: (v: string) => void }) {
  return (
    <fieldset className="ou-pickset">
      <legend>{label}</legend>
      <div>
        {options.map(([k, t]) => (
          <label key={k}><input type="radio" name={name} checked={value === k} onChange={() => onChange(k)} /><span>{t}</span></label>
        ))}
      </div>
    </fieldset>
  );
}
