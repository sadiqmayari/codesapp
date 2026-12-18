import { appOrigin, authServerMetadata, metadataHeaders } from '@/lib/oauth-metadata';

export const dynamic = 'force-dynamic';

/** RFC 8414 — where MCP clients (claude.ai) find the OAuth endpoints. */
export function GET(req: Request) {
  return new Response(JSON.stringify(authServerMetadata(appOrigin(req))), { headers: metadataHeaders });
}
