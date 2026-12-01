import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { Access, CustomRoleRow, resolveAccess } from '../auth/access';

interface Entry { at: number; access: Access }
const TTL_MS = 60_000;

/**
 * Effective access per user (role template + custom role + per-person
 * overrides), cached 60 s per process. Every write to a person's role /
 * overrides or to a custom role calls `invalidate*` — and role changes also
 * bump token_version, so other processes catch up on the next request.
 */
@Injectable()
export class AccessService {
  private cache = new Map<number, Entry>();
  private customCache = new Map<number, { at: number; row: CustomRoleRow | null }>();

  constructor(private readonly prisma: PrismaService) {}

  async forUser(u: {
    id: number;
    role: string;
    role_template?: string | null;
    custom_role_id?: number | null;
    permission_overrides?: unknown;
  }): Promise<Access> {
    const hit = this.cache.get(u.id);
    if (hit && Date.now() - hit.at < TTL_MS) return hit.access;
    const custom = u.custom_role_id ? await this.customRole(u.custom_role_id) : null;
    const access = resolveAccess({ role: u.role, roleTemplate: u.role_template, overrides: u.permission_overrides, custom });
    this.cache.set(u.id, { at: Date.now(), access });
    if (this.cache.size > 5000) this.cache.clear();
    return access;
  }

  /** Load + resolve by id (for /auth/me and services). */
  async forUserId(userId: number): Promise<Access | null> {
    const u = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, role: true, role_template: true, custom_role_id: true, permission_overrides: true },
    });
    return u ? this.forUser(u) : null;
  }

  private async customRole(id: number): Promise<CustomRoleRow | null> {
    const hit = this.customCache.get(id);
    if (hit && Date.now() - hit.at < TTL_MS) return hit.row;
    const row = await this.prisma.customRole.findUnique({ where: { id } });
    const r = row ? { id: row.id, name: row.name, base_template: row.base_template, permissions: row.permissions, settings: row.settings } : null;
    this.customCache.set(id, { at: Date.now(), row: r });
    return r;
  }

  invalidateUser(userId: number) {
    this.cache.delete(userId);
  }

  invalidateAll() {
    this.cache.clear();
    this.customCache.clear();
  }
}
