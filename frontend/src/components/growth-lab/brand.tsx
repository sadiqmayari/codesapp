'use client';

import { useEffect, useState } from 'react';
import { Rocket, Sparkles } from 'lucide-react';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/components/toast';
import { ApiError } from '@/lib/api';
import { useDesign } from '@/lib/design';
import { isPrivileged } from '@/lib/roles';
import { useAuth } from '@/context/auth-context';
import { getLibrary, patchProfile, type GlBrand, type GlOverview } from '@/lib/growth-lab';

const field = 'w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm';
const list = (v: string[]) => v.join(', ');
const split = (v: string) => v.split(/[,\n]/).map((x) => x.trim()).filter(Boolean);

const INTAKE = [
  ['product', 'What do you sell? (product, materials, sizes)'],
  ['cost', 'What does one unit cost you (incl. packing)?'],
  ['price', 'What will you sell it for?'],
  ['customer', 'Who buys it? (age, gender, city, why)'],
  ['cities', 'Which cities / countries do you deliver to?'],
  ['budget', 'Monthly marketing budget'],
  ['competitors', 'Brands you compete with'],
  ['goal', 'Your goal for the first 90 days'],
] as const;

export function BrandTab({ data, onSaved }: { data: GlOverview; onSaved: (d: GlOverview) => void }) {
  // Launch mode (founder answers, product cost) is owner/admin only.
  const { user } = useAuth();
  const canLaunch = isPrivileged(user?.role);
  const toast = useToast();
  const isNew = useDesign() === 'new';
  const [b, setB] = useState<GlBrand>(data.profile.brand);
  const [intake, setIntake] = useState<Record<string, string>>(data.profile.launch.intake);
  const [launchOn, setLaunchOn] = useState(data.profile.launch.enabled);
  const [lib, setLib] = useState<Awaited<ReturnType<typeof getLibrary>> | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    void getLibrary().then(setLib).catch(() => setLib({ avatars: [], voices: [] }));
  }, []);

  const save = async () => {
    setSaving(true);
    try {
      const saved = await patchProfile('brand', b as unknown as Record<string, unknown>);
      const d = canLaunch ? await patchProfile('launch', { enabled: launchOn, intake }) : saved;
      onSaved(d);
      setB(d.profile.brand);
      toast.success('Saved — the team uses this in every draft');
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not save');
    } finally {
      setSaving(false);
    }
  };

  const text = (k: keyof GlBrand, label: string, area = false) => (
    <label className="block text-sm">
      <span className="mb-1 block text-xs font-semibold text-muted">{label}</span>
      {area ? (
        <textarea rows={3} value={String(b[k] ?? '')} onChange={(e) => setB({ ...b, [k]: e.target.value })} className={field} />
      ) : (
        <input value={String(b[k] ?? '')} onChange={(e) => setB({ ...b, [k]: e.target.value })} className={field} />
      )}
    </label>
  );
  const arr = (k: 'usps' | 'bannedWords' | 'neverDo' | 'languages' | 'colors' | 'cities', label: string) => (
    <label className="block text-sm">
      <span className="mb-1 block text-xs font-semibold text-muted">{label}</span>
      <input defaultValue={list(b[k])} onBlur={(e) => setB({ ...b, [k]: split(e.target.value) })} className={field} />
    </label>
  );

  const filled = [b.name, b.category, b.oneLiner, b.pricePoint, b.audience, b.voice, b.visualStyle].filter((v) => String(v ?? '').trim()).length + [b.usps, b.languages, b.cities].filter((v) => v.length).length;

  return (
    <div className="space-y-4" data-nka="labform">
      {isNew && (
        <p className="nka-say">
          {b.name ? `${b.name}: ` : ''}{filled} of 10 main answers filled in. Every role reads this before it writes, so the more it knows, the more it sounds like you.
        </p>
      )}
      <Card>
        <CardHeader title={<span className="inline-flex items-center gap-1.5"><Sparkles className="h-4 w-4 text-violet-600" /> Brand profile</span>} description="Who you are and how you sound. Every role reads this before it writes." />
        <CardBody className="grid gap-3 md:grid-cols-2">
          {text('name', 'Brand name')}
          {text('category', 'Category (e.g. women’s lawn, skincare)')}
          {text('oneLiner', 'One-line pitch')}
          {text('pricePoint', 'Price point (e.g. mid, Rs 2–4k)')}
          {text('audience', 'Audience', true)}
          {text('voice', 'Voice / tone', true)}
          {arr('usps', 'Selling points (comma separated)')}
          {arr('languages', 'Languages (first = default)')}
          {arr('bannedWords', 'Banned words')}
          {arr('neverDo', 'Never do (short rules)')}
          {arr('colors', 'Brand colours (#hex)')}
          {arr('cities', 'Main cities')}
          {text('visualStyle', 'Look for photos and video', true)}
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm">
              <span className="mb-1 block text-xs font-semibold text-muted">Presenter avatar (HeyGen)</span>
              <select value={b.avatarId ?? ''} onChange={(e) => setB({ ...b, avatarId: e.target.value || null })} className={field}>
                <option value="">None</option>
                {lib?.avatars.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </label>
            <label className="block text-sm">
              <span className="mb-1 block text-xs font-semibold text-muted">Voice (ElevenLabs)</span>
              <select value={b.voiceId ?? ''} onChange={(e) => setB({ ...b, voiceId: e.target.value || null })} className={field}>
                <option value="">Default</option>
                {lib?.voices.map((v) => <option key={v.id} value={v.id}>{v.name}{v.labels.accent ? ` · ${v.labels.accent}` : ''}</option>)}
              </select>
            </label>
          </div>
        </CardBody>
      </Card>

      {canLaunch && <Card>
        <CardHeader
          title={<span className="inline-flex items-center gap-1.5"><Rocket className="h-4 w-4 text-violet-600" /> Launch mode — starting a brand from zero</span>}
          description="The team runs a 4-stage launch: foundation → store and content → pre-launch demand → launch and first tests. Answer these so it can write your positioning and brand kit."
          action={<Switch checked={launchOn} onChange={setLaunchOn} label="Launch mode" />}
        />
        {launchOn && (
          <CardBody className="grid gap-3 md:grid-cols-2">
            {INTAKE.map(([k, label]) => (
              <label key={k} className="block text-sm">
                <span className="mb-1 block text-xs font-semibold text-muted">{label}</span>
                <input value={intake[k] ?? ''} onChange={(e) => setIntake({ ...intake, [k]: e.target.value })} className={field} />
              </label>
            ))}
            <p className="text-xs text-muted md:col-span-2">Honest limits: the team can’t make the product, open accounts or pass Meta verification for you, and the first 4–6 weeks are for learning, not scaling.</p>
          </CardBody>
        )}
      </Card>}

      <div className={isNew ? 'nka-savebar' : 'flex justify-end'}>
        <Button onClick={save} loading={saving}>Save brand</Button>
      </div>
    </div>
  );
}
