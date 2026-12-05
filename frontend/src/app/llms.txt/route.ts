// /llms.txt — a short, plain-text map of CodesApp's public pages for AI
// assistants and answer engines (llmstxt.org format). Public pages only.

const BASE = (process.env.APP_URL || 'https://apps.codentra.pk').replace(/\/$/, '');

const BODY = `# CodesApp

> CodesApp is a WhatsApp CRM and order-operations platform for online stores, built by Codentra (Pakistan). It joins a shared team inbox for WhatsApp, Facebook Messenger and Instagram to Shopify and WooCommerce orders, courier booking and tracking (TCS, Leopards, M&P, PostEx, Trax, Rocket, RapidXpk, DEX), stock, ads reporting and profit.

Key facts:
- Uses the official Meta WhatsApp Cloud API with the business's own number.
- Confirms cash-on-delivery orders on WhatsApp, books couriers, tracks parcels and reconciles courier COD payments.
- Optional AI agent replies to customers using the store's own products and policies.
- Shoppers can track any parcel booked through CodesApp at https://track.codentra.pk (status only; no personal details).

## Pages
- [CodesApp home](${BASE}/): features, pricing and FAQ
- [Track a parcel](https://track.codentra.pk/): look up a parcel by tracking number; explains each courier status
- [Privacy policy](${BASE}/privacy)
- [Terms of service](${BASE}/terms)
- [Data deletion](${BASE}/data-deletion)

## Guides (on codentra.pk)
- [All guides](https://codentra.pk/guides): parcel tracking, cash-on-delivery returns, WhatsApp order confirmation, couriers, stock and profit for online stores in Pakistan
- [Codentra llms.txt](https://codentra.pk/llms.txt)

## Contact
- Company: Codentra — https://codentra.pk
- Email: admin@codentra.pk
`;

export function GET() {
  return new Response(BODY, {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=3600',
    },
  });
}
