import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { GrowthModule } from '../growth/growth.module';
import { McpEndpointController, McpTokensController } from './mcp.controller';
import { McpService } from './mcp.service';
import { McpOAuthService } from './mcp-oauth.service';
import { McpOAuthConsentController, McpOAuthPublicController } from './mcp-oauth.controller';

/**
 * CodesApp MCP server (LEAF: imports Growth). Lets a tenant use their store's
 * Growth data and ad changes from Claude with a personal access token.
 */
@Module({
  imports: [AuthModule, GrowthModule],
  // Token routes first: `mcp/tokens` must not be swallowed by the bare `mcp` routes.
  controllers: [McpTokensController, McpOAuthConsentController, McpOAuthPublicController, McpEndpointController],
  providers: [McpService, McpOAuthService],
})
export class McpModule {}
