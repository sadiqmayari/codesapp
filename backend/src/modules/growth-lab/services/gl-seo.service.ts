import { BadRequestException, Injectable, OnModuleInit } from '@nestjs/common';
import { ShopifyService } from '../../integrations/shopify/shopify.service';
import { GlActionsService, type ActionRow, type Actor } from './gl-actions.service';
import { GlContextService, type GlContext } from './gl-context.service';
import { GlBrainService } from './gl-brain.service';

interface ProductCopy {
  angle: string;
  descriptionHtml: string;
}
interface ArticleDraft {
  title: string;
  summary: string;
  bodyHtml: string;
  tags: string[];
  angle: string;
}

const stripHtml = (h: string) => h.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
/** Only harmless tags survive — the HTML lands on the store front. */
const safeHtml = (h: string) =>
  h
    .replace(/<\s*(script|style|iframe|object|embed|form)[\s\S]*?<\s*\/\s*\1\s*>/gi, '')
    .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript:/gi, '')
    .slice(0, 60_000);

/**
 * SEO / GEO role: product descriptions with FAQ (answer-engine friendly) and
 * blog articles. Articles are created HIDDEN so the owner publishes them.
 */
@Injectable()
export class GlSeoService implements OnModuleInit {
  constructor(
    private readonly shopify: ShopifyService,
    private readonly actions: GlActionsService,
    private readonly ctxSvc: GlContextService,
    private readonly brain: GlBrainService,
  ) {}

  onModuleInit() {
    this.actions.register(['seo_product'], {
      execute: async (a, actor) => {
        const p = a.payload as { productGid: string; after: string };
        await this.setDescription(actor.companyId, p.productGid, p.after);
        return { links: { productGid: p.productGid } };
      },
      undo: async (a: ActionRow, actor: Actor) => {
        const p = a.payload as { productGid: string; before: string };
        await this.setDescription(actor.companyId, p.productGid, p.before);
      },
    });
    this.actions.register(['seo_article'], {
      execute: async (a, actor) => {
        const p = a.payload as unknown as ArticleDraft;
        const id = await this.createArticle(actor.companyId, p);
        return { links: { articleGid: id }, note: 'Created hidden — publish it from Shopify when you are happy' };
      },
      undo: async (a, actor) => {
        const id = (a.links as { articleGid?: string } | null)?.articleGid;
        if (id) await this.gql(actor.companyId, `mutation($id: ID!){ articleDelete(id:$id){ userErrors{ message } } }`, { id });
      },
    });
  }

  private async gql<T>(companyId: number, query: string, vars: Record<string, unknown>): Promise<T> {
    const api = await this.shopify.requireAdminApi(companyId);
    return this.shopify.shopifyGraphql<T>(api.shopDomain, api.apiVersion, api.token, query, vars);
  }

  private async setDescription(companyId: number, productGid: string, html: string) {
    const r = await this.gql<{ productUpdate?: { userErrors?: Array<{ message: string }> } }>(
      companyId,
      `mutation($input: ProductInput!){ productUpdate(input:$input){ userErrors{ message } } }`,
      { input: { id: productGid, descriptionHtml: html } },
    );
    const err = r?.productUpdate?.userErrors?.[0]?.message;
    if (err) throw new BadRequestException(`Shopify: ${err}`);
  }

  private async createArticle(companyId: number, d: ArticleDraft): Promise<string> {
    const blogs = await this.gql<{ blogs?: { nodes?: Array<{ id: string }> } }>(companyId, `{ blogs(first: 1){ nodes{ id } } }`, {});
    const blogId = blogs?.blogs?.nodes?.[0]?.id;
    if (!blogId) throw new BadRequestException('The store has no blog yet — create one in Shopify (Online Store → Blog posts)');
    const r = await this.gql<{ articleCreate?: { article?: { id: string }; userErrors?: Array<{ message: string }> } }>(
      companyId,
      `mutation($article: ArticleCreateInput!){ articleCreate(article:$article){ article{ id } userErrors{ message } } }`,
      { article: { blogId, title: d.title, body: d.bodyHtml, summary: d.summary, tags: d.tags, isPublished: false, author: { name: 'Team' } } },
    );
    const err = r?.articleCreate?.userErrors?.[0]?.message;
    if (err) throw new BadRequestException(`Shopify: ${err}${/access|scope/i.test(err) ? ' (the store token needs write_content)' : ''}`);
    const id = r?.articleCreate?.article?.id;
    if (!id) throw new BadRequestException('Shopify did not create the article (the store token may need write_content)');
    return id;
  }

  async draftProduct(companyId: number, brief: { variantId?: string; note?: string }, taskId: number | null = null, ctx?: GlContext) {
    ctx ??= await this.ctxSvc.load(companyId);
    const product = this.ctxSvc.product(ctx, brief.variantId) ?? ctx.facts.products[0];
    if (!product) return { status: 'skipped' as const, reason: 'No products sold yet' };
    const cur = await this.gql<{ productVariant?: { product?: { id: string; title: string; descriptionHtml: string } } }>(
      companyId,
      `query($id: ID!){ productVariant(id:$id){ product{ id title descriptionHtml } } }`,
      { id: product.variantId },
    ).catch(() => null);
    const prod = cur?.productVariant?.product;
    if (!prod) return { status: 'skipped' as const, reason: 'Could not read the product from the store' };

    const d = await this.brain.json<ProductCopy>({
      companyId,
      tier: 'smart',
      role: 'You are the SEO and AI-search (GEO) writer of this brand. You write product pages that rank on Google and get quoted by ChatGPT, Gemini and Perplexity.',
      brand: ctx.profile.brand,
      lessons: ctx.lessons,
      facts: ctx.factText,
      task: [
        `Rewrite the description of "${prod.title}". Current description (keep every true detail, never invent materials, sizes or claims):`,
        `<current>\n${stripHtml(prod.descriptionHtml).slice(0, 4000) || '(empty)'}\n</current>`,
        brief.note ? `Plan note: ${brief.note}` : '',
        'Structure: a clear first sentence that says what it is and who it is for; short benefit bullets (<ul>); details; then an FAQ (<h3>Questions</h3> + 3–5 <p><strong>Q</strong> A</p>) answering real buyer questions (size, care, delivery, cash on delivery only if facts say COD). Plain HTML only: p, ul, li, strong, h3.',
        'Return {"angle": short focus keyword, "descriptionHtml": html}',
      ]
        .filter(Boolean)
        .join('\n'),
      maxTokens: 3000,
    });
    if (!d?.descriptionHtml) return { status: 'skipped' as const, reason: 'The writer returned nothing' };
    const html = safeHtml(d.descriptionHtml);
    const { checks } = await this.ctxSvc.checkText(ctx, stripHtml(html), { products: [product] });
    return this.actions.propose({
      companyId,
      role: 'seo',
      kind: 'seo_product',
      title: `Product page: ${prod.title}`,
      target: prod.id,
      angle: d.angle,
      payload: { productGid: prod.id, productTitle: prod.title, before: prod.descriptionHtml ?? '', after: html },
      checks,
      taskId,
    });
  }

  async draftArticle(companyId: number, brief: { topic?: string; note?: string }, taskId: number | null = null, ctx?: GlContext) {
    ctx ??= await this.ctxSvc.load(companyId);
    const d = await this.brain.json<ArticleDraft>({
      companyId,
      tier: 'smart',
      role: 'You are the SEO and AI-search (GEO) writer of this brand. You write helpful blog articles that answer what buyers search for.',
      brand: ctx.profile.brand,
      lessons: ctx.lessons,
      facts: ctx.factText,
      task: [
        brief.topic ? `Topic: ${brief.topic}` : 'Pick a topic buyers of this category search for (buying guide, how to choose, care guide, gift guide, size guide).',
        brief.note ? `Plan note: ${brief.note}` : '',
        this.ctxSvc.avoidAngles(ctx, ['seo_article']),
        '700–1100 words. Start with a 2-sentence direct answer. Use <h2>/<h3>, short paragraphs, a list, and an FAQ section at the end. Mention the brand\'s products by name only from <facts>. Plain HTML only.',
        'Return {"title": string, "summary": 1–2 sentences, "bodyHtml": html, "tags": string[] (max 5), "angle": the main keyword}',
      ]
        .filter(Boolean)
        .join('\n'),
      maxTokens: 4000,
    });
    if (!d?.bodyHtml || !d.title) return { status: 'skipped' as const, reason: 'The writer returned nothing' };
    const body = safeHtml(d.bodyHtml);
    const { checks } = await this.ctxSvc.checkText(ctx, `${d.title}\n${stripHtml(body)}`.slice(0, 6000), { products: ctx.facts.products });
    return this.actions.propose({
      companyId,
      role: 'seo',
      kind: 'seo_article',
      title: `Blog: ${d.title}`.slice(0, 255),
      angle: d.angle || d.title,
      payload: { title: d.title.slice(0, 255), summary: (d.summary ?? '').slice(0, 500), bodyHtml: body, tags: (d.tags ?? []).slice(0, 5).map(String), angle: d.angle },
      checks,
      taskId,
    });
  }
}
