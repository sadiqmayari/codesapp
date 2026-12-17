import { apiFetch } from '@/lib/api';

export type PrSubmissionStatus = 'unverified' | 'new' | 'approved' | 'declined' | 'sent';

/** Review hints set by the server (backend modules/pr/pr-rules.ts). */
export type PrFlag =
  | 'phone_changed'
  | 'location_outside'
  | 'location_unknown'
  | 'low_followers'
  | 'repeat_no_show'
  | 'blacklisted';

export const PR_FLAG_META: Record<PrFlag, { label: string; hint: string; cls: string }> = {
  phone_changed: { label: 'Other WhatsApp', hint: 'Confirmed from a different number than the one typed', cls: 'bg-amber-100 text-amber-800' },
  location_outside: { label: 'Outside area', hint: 'Applied from outside the campaign countries', cls: 'bg-red-100 text-red-700' },
  location_unknown: { label: 'Location unknown', hint: 'Could not read where they applied from', cls: 'bg-gray-100 text-gray-600' },
  low_followers: { label: 'Low followers', hint: 'Below the campaign minimum (self-reported)', cls: 'bg-amber-100 text-amber-800' },
  repeat_no_show: { label: 'Past no-show', hint: 'Did not post for an earlier package', cls: 'bg-red-100 text-red-700' },
  blacklisted: { label: 'Blacklisted', hint: 'On your blacklist', cls: 'bg-red-600 text-white' },
};

export type OutcomeStatus = 'pending' | 'posted' | 'no_show';
export type InfluencerStatus = 'active' | 'vip' | 'blacklisted';
export type VideoStatus = 'posted' | 'approved' | 'rejected';
export type VideoPlatform = 'instagram' | 'tiktok' | 'youtube' | 'other';

export interface PrVideo {
  id: number;
  company_id: number;
  submission_id: number;
  influencer_id: number | null;
  url: string;
  platform: VideoPlatform | null;
  status: VideoStatus;
  notes: string | null;
  posted_at: string | null;
  created_at: string;
}

export interface PrFormData {
  category?: string;
  videoTypes?: string[];
  about?: string;
  whyCollaborate?: string;
  contentPlan?: string;
  videosCount?: string;
  productPreference?: string | null;
  followersText?: string;
  address?: {
    name?: string;
    number?: string;
    house?: string;
    street?: string;
    landmark?: string;
    city?: string;
  };
  adsConsent?: boolean;
  termsConsent?: boolean;
}

export interface PrCampaign {
  id: number;
  company_id: number;
  name: string;
  slug: string | null;
  intro: string | null;
  terms: string | null;
  public_token: string;
  active: boolean;
  created_at: string;
  updated_at: string;
  _count?: { submissions: number };
  company_public_slug?: string | null;
  allowed_countries?: string[] | null;
  strict_location?: boolean;
  min_followers?: number | null;
  max_submissions?: number | null;
  closes_at?: string | null;
  assign_user_id?: number | null;
}

/** Verified-applications rules a campaign can carry. */
export interface CampaignRules {
  allowedCountries?: string[] | null;
  strictLocation?: boolean;
  minFollowers?: number | null;
  maxSubmissions?: number | null;
  closesAt?: string | null;
  assignUserId?: number | null;
}

export interface PrSubmission {
  id: number;
  company_id: number;
  campaign_id: number;
  influencer_id: number | null;
  influencer_name: string;
  phone: string | null;
  email: string | null;
  city: string | null;
  address: string | null;
  instagram: string | null;
  tiktok: string | null;
  follower_count: number | null;
  product_wishlist: string | null;
  form_data: PrFormData | null;
  status: PrSubmissionStatus;
  decided_by_user_id: number | null;
  decided_at: string | null;
  shopify_order_gid: string | null;
  order_name: string | null;
  outcome: OutcomeStatus | null;
  post_url: string | null;
  posted_at: string | null;
  created_at: string;
  campaign?: { id: number; name: string };
  videos?: PrVideo[];
  verified_at?: string | null;
  verified_phone?: string | null;
  phone_country?: string | null;
  ip_country?: string | null;
  flags?: PrFlag[] | null;
  conversation_id?: number | null;
  influencer?: { id: number; status: InfluencerStatus; packages_count: number } | null;
}

export interface PrInfluencer {
  id: number;
  company_id: number;
  name: string;
  phone: string | null;
  email: string | null;
  city: string | null;
  address: string | null;
  instagram: string | null;
  tiktok: string | null;
  other_social: string | null;
  follower_count: number | null;
  niche: string | null;
  status: InfluencerStatus;
  notes: string | null;
  tags: string[] | null;
  packages_count: number;
  last_package_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProductVariant {
  variantId: string;
  productTitle: string;
  variantTitle: string;
  price: string;
  sku: string | null;
  image: string | null;
  available: boolean;
}

// ── Campaigns ────────────────────────────────────────────────────────────────
export function listCampaigns(): Promise<PrCampaign[]> {
  return apiFetch<PrCampaign[]>('/pr/campaigns');
}
export function createCampaign(body: {
  name: string;
  intro?: string;
  terms?: string;
} & CampaignRules): Promise<PrCampaign> {
  return apiFetch<PrCampaign>('/pr/campaigns', { method: 'POST', body });
}
export function updateCampaign(
  id: number,
  body: { name?: string; intro?: string; terms?: string; active?: boolean } & CampaignRules,
): Promise<PrCampaign> {
  return apiFetch<PrCampaign>(`/pr/campaigns/${id}`, { method: 'PATCH', body });
}
export function deleteCampaign(id: number): Promise<unknown> {
  return apiFetch(`/pr/campaigns/${id}`, { method: 'DELETE' });
}

// ── Submissions ────────────────────────────────────────────────────────────────
export interface SubmissionPage {
  rows: PrSubmission[];
  total: number;
  page: number;
  limit: number;
}

export function listSubmissions(
  filter?: {
    campaignId?: number;
    status?: string;
    q?: string;
    flag?: string;
    page?: number;
    limit?: number;
  },
  signal?: AbortSignal,
): Promise<SubmissionPage> {
  const q = new URLSearchParams();
  if (filter?.campaignId) q.set('campaignId', String(filter.campaignId));
  if (filter?.status && filter.status !== 'all') q.set('status', filter.status);
  if (filter?.q?.trim()) q.set('q', filter.q.trim());
  if (filter?.flag) q.set('flag', filter.flag);
  if (filter?.page) q.set('page', String(filter.page));
  if (filter?.limit) q.set('limit', String(filter.limit));
  const qs = q.toString();
  return apiFetch<SubmissionPage>(`/pr/submissions${qs ? `?${qs}` : ''}`, { signal });
}

/** A verified creator's WhatsApp chat (PR staff: only theirs). */
export interface PrChat {
  conversationId: number;
  submissionId: number;
  influencerName: string;
  instagram: string | null;
  phone: string | null;
  status: PrSubmissionStatus;
  campaign: { id: number; name: string } | null;
  lastMessage: string | null;
  lastMessageAt: string | null;
  unread: number;
  windowOpen: boolean;
  assignedTo: { id: number; name: string } | null;
}

export function listPrChats(): Promise<PrChat[]> {
  return apiFetch<PrChat[]>('/pr/chats');
}

export function listPrTeam(): Promise<{ id: number; name: string; role: string }[]> {
  return apiFetch('/pr/team');
}
export interface ManualSubmissionInput {
  campaignId: number;
  influencerName: string;
  phone?: string;
  email?: string;
  instagram?: string;
  tiktok?: string;
  city?: string;
  address?: string;
  followerCount?: number;
  niche?: string;
  notes?: string;
}
export function createManualSubmission(
  body: ManualSubmissionInput,
): Promise<PrSubmission> {
  return apiFetch<PrSubmission>('/pr/submissions', { method: 'POST', body });
}
export function decideSubmission(
  id: number,
  decision: 'approved' | 'declined',
): Promise<PrSubmission> {
  return apiFetch<PrSubmission>(`/pr/submissions/${id}/decide`, {
    method: 'PATCH',
    body: { decision },
  });
}
export function sendPackage(
  id: number,
  lineItems: { variantId: string; quantity: number }[],
  opts?: { countryCode?: string; storeId?: number },
): Promise<{ order: { orderName: string; adminUrl: string } }> {
  return apiFetch(`/pr/submissions/${id}/send-package`, {
    method: 'POST',
    body: { lineItems, ...opts },
  });
}

export function searchProducts(query: string): Promise<ProductVariant[]> {
  return apiFetch<ProductVariant[]>('/shopify/products', { params: { query } });
}

// ── Public submission link ────────────────────────────────────────────────────
/**
 * The influencer form URL. Prefers the branded subdomain
 * pr.codentra.pk/<tenant>/<campaign> when the tenant has a public slug and the
 * campaign has a slug; otherwise falls back to the legacy token link.
 */
export function publicFormUrl(c: PrCampaign): string {
  const origin =
    typeof window !== 'undefined' ? window.location.origin : '';
  if (c.company_public_slug && c.slug) {
    return `https://pr.codentra.pk/${c.company_public_slug}/${c.slug}`;
  }
  return `${origin}/pr-apply/${c.public_token}`;
}

// ── Influencer CRM ────────────────────────────────────────────────────────────
export function listInfluencers(filter?: {
  status?: string;
  q?: string;
}): Promise<PrInfluencer[]> {
  const q = new URLSearchParams();
  if (filter?.status && filter.status !== 'all') q.set('status', filter.status);
  if (filter?.q) q.set('q', filter.q);
  const qs = q.toString();
  return apiFetch<PrInfluencer[]>(`/pr/influencers${qs ? `?${qs}` : ''}`);
}

export function getInfluencer(
  id: number,
): Promise<{ profile: PrInfluencer; submissions: PrSubmission[] }> {
  return apiFetch(`/pr/influencers/${id}`);
}

export function updateInfluencer(
  id: number,
  patch: Partial<
    Pick<
      PrInfluencer,
      | 'name' | 'phone' | 'email' | 'city' | 'address' | 'instagram'
      | 'tiktok' | 'other_social' | 'follower_count' | 'niche' | 'status'
      | 'notes' | 'tags'
    >
  >,
): Promise<PrInfluencer> {
  return apiFetch(`/pr/influencers/${id}`, { method: 'PATCH', body: patch });
}

export function setSubmissionOutcome(
  id: number,
  outcome: OutcomeStatus,
  postUrl?: string,
): Promise<PrSubmission> {
  return apiFetch(`/pr/submissions/${id}/outcome`, {
    method: 'PATCH',
    body: { outcome, postUrl },
  });
}

// ── Influencer videos (one submission → many) ─────────────────────────────────
export interface VideoInput {
  url: string;
  platform?: VideoPlatform;
  status?: VideoStatus;
  notes?: string;
}

export function addVideo(submissionId: number, body: VideoInput): Promise<PrVideo> {
  return apiFetch(`/pr/submissions/${submissionId}/videos`, {
    method: 'POST',
    body,
  });
}

export function updateVideo(
  videoId: number,
  patch: Partial<VideoInput>,
): Promise<PrVideo> {
  return apiFetch(`/pr/videos/${videoId}`, { method: 'PATCH', body: patch });
}

export function deleteVideo(videoId: number): Promise<unknown> {
  return apiFetch(`/pr/videos/${videoId}`, { method: 'DELETE' });
}

// ── PR Orders (sent packages + live courier tracking) ─────────────────────────
/**
 * A shipped PR package: the `ContactOrder` fields (so it feeds
 * `OrderTrackingModal` + the `lib/contact-orders` helpers unchanged) plus the
 * PR context (influencer, campaign, video progress).
 */
export interface PrOrderRow {
  submissionId: number;
  influencerId: number | null;
  influencerName: string;
  campaign: { id: number; name: string } | null;
  videosDelivered: number;
  videosPromised: number | null;
  sentAt: string | null;
  orderGid: string;
  orderName: string | null;
  financialStatus: string | null;
  fulfillmentStatus: string | null;
  shipmentId: number | null;
  shipmentStatus: string | null;
  courierType: string | null;
  trackingNumber: string | null;
  trackingUrl: string | null;
  total: number | null;
  outstanding: number | null;
  currency: string | null;
  createdAt: string | null;
  itemsSummary: string | null;
  cancelled: boolean;
  archived: boolean;
}

export function listPrOrders(): Promise<PrOrderRow[]> {
  return apiFetch<PrOrderRow[]>('/pr/orders');
}

export const VIDEO_PLATFORMS: VideoPlatform[] = [
  'instagram',
  'tiktok',
  'youtube',
  'other',
];

export const VIDEO_STATUS_META: Record<
  VideoStatus,
  { label: string; cls: string }
> = {
  posted: { label: 'Posted', cls: 'bg-sky-100 text-sky-700' },
  approved: { label: 'Approved', cls: 'bg-emerald-100 text-emerald-700' },
  rejected: { label: 'Rejected', cls: 'bg-red-100 text-red-700' },
};

export const VIDEO_PLATFORM_META: Record<VideoPlatform, string> = {
  instagram: 'bg-pink-100 text-pink-700',
  tiktok: 'bg-gray-900 text-white',
  youtube: 'bg-red-100 text-red-700',
  other: 'bg-gray-100 text-gray-600',
};

export const SUBMISSION_STATUS_META: Record<
  PrSubmissionStatus,
  { label: string; cls: string }
> = {
  unverified: { label: 'Waiting for WhatsApp', cls: 'bg-gray-100 text-gray-600' },
  new: { label: 'New', cls: 'bg-blue-100 text-blue-700' },
  approved: { label: 'Approved', cls: 'bg-green-100 text-green-700' },
  declined: { label: 'Declined', cls: 'bg-gray-200 text-gray-600' },
  sent: { label: 'Package sent', cls: 'bg-violet-100 text-violet-700' },
};

export const INFLUENCER_STATUS_META: Record<
  InfluencerStatus,
  { label: string; cls: string }
> = {
  active: { label: 'Active', cls: 'bg-green-100 text-green-700' },
  vip: { label: 'VIP', cls: 'bg-amber-100 text-amber-700' },
  blacklisted: { label: 'Blacklisted', cls: 'bg-red-100 text-red-700' },
};
