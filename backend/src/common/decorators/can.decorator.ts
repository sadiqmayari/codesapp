import { SetMetadata } from '@nestjs/common';
import type { Perm } from '../auth/access';

export const CAN_KEY = 'can_perms';

/**
 * Require ANY of these permissions (common/auth/access.ts). Checked by
 * TenantGuard after the legacy @Roles check, so it can only NARROW access
 * inside a base role (e.g. agent "Order desk" may book, "Chat sales agent"
 * may not unless the right is added on their profile). Method overrides class.
 */
export const Can = (...perms: Perm[]) => SetMetadata(CAN_KEY, perms);
