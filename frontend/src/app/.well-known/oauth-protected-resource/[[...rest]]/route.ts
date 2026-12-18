import { appOrigin, metadataHeaders, protectedResourceMetadata } from '@/lib/oauth-metadata';

export const dynamic = 'force-dynamic';

/** RFC 9728 — /.well-known/oauth-protected-resource and …/api/mcp: the MCP endpoint and its authorization server. */
export function GET(req: Request) {
  return new Response(JSON.stringify(protectedResourceMetadata(appOrigin(req))), { headers: metadataHeaders });
}
