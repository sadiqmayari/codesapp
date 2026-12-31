import { TrackingLinkService } from '../../common/services/tracking-link.service';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';
import * as nodemailer from 'nodemailer';
import * as https from 'https';
import { PrismaService } from '../../prisma/prisma.service';
import { FeatureService } from '../../common/services/feature.service';
import { AccessService } from '../../common/services/access.service';
import { WorkHoursLockService } from '../../common/services/work-hours-lock.service';
import { RegisterDto } from './dto/register.dto';
import { escapeHtml } from '../../common/utils/escape-html';
import { LoginDto } from './dto/login.dto';

const BCRYPT_ROUNDS = 12;
const RESET_TOKEN_TTL_MS = 60 * 60 * 1000; // 1 hour — matches the reset email copy
const VERIFY_TOKEN_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours — matches the verify email copy

import { normalizeRefCode } from '../agencies/agency-math';
@Injectable()
export class AuthService {
  private readonly mailer: nodemailer.Transporter;
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly feature: FeatureService,
    private readonly workLock: WorkHoursLockService,
    private readonly accessSvc: AccessService,
    private readonly trackingLinks: TrackingLinkService,
  ) {
    const port = Number(this.config.get('SMTP_PORT') ?? 587);
    // Port 465 = implicit TLS (secure:true). 587/25 = STARTTLS (secure:false).
    // SMTP_SECURE env can force it explicitly ("true"/"false").
    const secureEnv = (this.config.get<string>('SMTP_SECURE') ?? '').toLowerCase();
    const secure =
      secureEnv === 'true' ? true : secureEnv === 'false' ? false : port === 465;
    const host = this.config.get<string>('SMTP_HOST');
    if (!host) {
      this.logger.warn(
        'SMTP_HOST not set — verification/reset emails will NOT be sent. ' +
          'Activate new tenants via super-admin (clients/:id/activate).',
      );
    }
    this.mailer = nodemailer.createTransport({
      host,
      port,
      secure,
      auth: {
        user: this.config.get('SMTP_USER'),
        pass: this.config.get('SMTP_PASS'),
      },
    });
  }

  async register(dto: RegisterDto) {
    const email = dto.email.trim().toLowerCase();
    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) throw new ConflictException('Email already registered');

    // New workspaces land on the super-admin's DEFAULT plan (Plans → "Make
    // default for signup"). Legacy fallback: the plan named starter. Signup
    // never creates a plan any more (it used to create a hidden one on a rename).
    const subscription =
      (await this.prisma.subscription.findFirst({
        where: { is_default: true, archived_at: null },
        orderBy: { id: 'asc' },
      })) ??
      (await this.prisma.subscription.findFirst({
        where: { plan_name: 'starter', archived_at: null },
        orderBy: { id: 'asc' },
      }));
    if (!subscription) {
      this.logger.error('register: no default signup plan configured');
      throw new BadRequestException(
        'Sign-ups are closed right now. Please contact us on WhatsApp.',
      );
    }

    // The plan the visitor clicked on the pricing card → a pending plan
    // request the super-admin sees while reviewing the signup.
    let requestedPlanId: number | null = null;
    const planNum = Number(dto.plan);
    if (Number.isInteger(planNum) && planNum > 0 && planNum !== subscription.id) {
      const wanted = await this.prisma.subscription.findFirst({
        where: { id: planNum, is_public: true, archived_at: null },
        select: { id: true },
      });
      requestedPlanId = wanted?.id ?? null;
    }

    const clip = (v: string | undefined, n: number) => (v ? v.trim().slice(0, n) || undefined : undefined);
    const signupMeta = {
      plan: requestedPlanId ?? subscription.id,
      phone: clip(dto.phone, 32),
      utm: {
        source: clip(dto.utmSource, 120),
        medium: clip(dto.utmMedium, 120),
        campaign: clip(dto.utmCampaign, 160),
        content: clip(dto.utmContent, 160),
        term: clip(dto.utmTerm, 160),
      },
      referrer: clip(dto.referrer, 500),
      landingPage: clip(dto.landingPage, 500),
      agencyRef: clip(dto.agencyRef, 32),
      at: new Date().toISOString(),
    };

    // Agency partners: a referral code links the new client to an ACTIVE agency.
    let agencyId: number | null = null;
    const refCode = normalizeRefCode(dto.agencyRef);
    if (refCode) {
      const agency = await this.prisma.agency.findUnique({ where: { ref_code: refCode }, select: { id: true, status: true } });
      if (agency?.status === 'active') agencyId = agency.id;
    }

    const hash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);
    const verifyToken = uuidv4();
    const verifyExpiresAt = Date.now() + VERIFY_TOKEN_TTL_MS;

    // Company + owner (+ requested plan) in ONE transaction — a failure in
    // between used to leave an orphan company with no user.
    try {
      await this.prisma.$transaction(async (tx) => {
        const company = await tx.company.create({
          data: {
            company_name: dto.companyName.trim(),
            // Address of its public order-tracking pages (editable in Settings).
            public_slug: await this.trackingLinks.freeSlug(dto.companyName, tx),
            address: dto.address?.trim() || undefined,
            subscription_id: subscription.id,
            activation_status: 'pending',
            onboarding_status: { completed: false },
            signup_meta: signupMeta,
            ...(agencyId ? { agency_id: agencyId, agency_linked_at: new Date() } : {}),
          },
        });
        const user = await tx.user.create({
          data: {
            company_id: company.id,
            name: dto.name.trim(),
            email,
            password_hash: hash,
            role: 'owner',
            status: 'pending',
            // Email token + expiry (so the "valid for 24 hours" link is enforced).
            totp_secret: `${verifyToken}:${verifyExpiresAt}`,
          },
        });
        if (requestedPlanId) {
          await tx.planChangeRequest.create({
            data: {
              company_id: company.id,
              requested_subscription_id: requestedPlanId,
              current_subscription_id: subscription.id,
              note: 'Picked on the pricing page at signup',
              created_by_user_id: user.id,
              status: 'pending',
            },
          });
        }
      });
    } catch (e) {
      // Two signups with the same email at once → the unique index wins.
      if ((e as { code?: string }).code === 'P2002') {
        throw new ConflictException('Email already registered');
      }
      throw e;
    }

    await this.sendVerificationEmail(email, dto.name, verifyToken);

    return {
      message:
        'Check your email to confirm your address. Our team then reviews your workspace, usually within one working day.',
    };
  }

  async verifyEmail(token: string) {
    const user = await this.prisma.user.findFirst({
      where: { totp_secret: { startsWith: `${token}:` }, status: 'pending' },
    });
    if (!user || !this.isTokenLive(user.totp_secret)) {
      throw new BadRequestException({
        message: 'This link is invalid or has expired.',
        code: 'VERIFY_LINK_INVALID',
      });
    }

    await this.prisma.user.update({
      where: { id: user.id },
      // Stays pending until the super-admin activates the workspace.
      data: { totp_secret: null, email_verified_at: new Date() },
    });

    const company = await this.prisma.company.findUnique({
      where: { id: user.company_id ?? 0 },
      select: { company_name: true },
    });
    await this.send(
      user.email,
      'We got your CodesApp signup',
      `<h2>Thanks, ${escapeHtml(user.name)}</h2>` +
        `<p>Your email is confirmed. Our team is reviewing <strong>${escapeHtml(company?.company_name ?? 'your workspace')}</strong> and usually switches it on within one working day.</p>` +
        `<p>We'll email you the moment it's ready.</p>`,
    );

    return { message: 'Email confirmed. Our team is reviewing your workspace.' };
  }

  /**
   * Send a fresh confirmation link. Same answer whether or not the email
   * exists / is already confirmed (no account enumeration).
   */
  async resendVerification(rawEmail: string) {
    const email = rawEmail.trim().toLowerCase();
    const answer = { message: 'If that account still needs confirming, a new link is on its way.' };
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user || user.status !== 'pending' || user.email_verified_at) return answer;
    const token = uuidv4();
    await this.prisma.user.update({
      where: { id: user.id },
      data: { totp_secret: `${token}:${Date.now() + VERIFY_TOKEN_TTL_MS}` },
    });
    await this.sendVerificationEmail(email, user.name, token);
    return answer;
  }

  async login(dto: LoginDto, res: { cookie: Function }) {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email },
      include: { company: true },
    });

    if (!user) throw new UnauthorizedException('Invalid credentials');

    const valid = await bcrypt.compare(dto.password, user.password_hash);
    if (!valid) throw new UnauthorizedException('Invalid credentials');

    // Super admins must use the dedicated super-admin portal, never the
    // tenant login (different guard/IP model; no company context).
    if (user.role === 'super_admin') {
      throw new UnauthorizedException(
        'Super admin accounts must sign in at /super-admin/login',
      );
    }

    if (user.status !== 'active') {
      // Tell the person what's actually blocking them.
      if (user.status === 'pending' && !user.email_verified_at) {
        throw new UnauthorizedException({
          message: 'Confirm your email first. We sent you a link when you signed up.',
          code: 'EMAIL_NOT_VERIFIED',
        });
      }
      if (user.status === 'pending' || user.company?.activation_status === 'pending') {
        throw new UnauthorizedException({
          message: "Your workspace is waiting for approval. We'll email you when it's on.",
          code: 'AWAITING_APPROVAL',
        });
      }
      throw new UnauthorizedException('Account not active. Contact support.');
    }
    await this.workLock.assertMayUseApp(user);

    const payload = {
      sub: user.id,
      companyId: user.company_id,
      role: user.role,
      email: user.email,
      tv: user.token_version,
    };

    const accessToken = this.jwt.sign(payload, {
      secret: this.config.get('JWT_SECRET'),
      expiresIn: this.config.get('JWT_EXPIRES_IN') ?? '7d',
    });

    const refreshToken = this.jwt.sign(payload, {
      secret: this.config.get('JWT_REFRESH_SECRET'),
      expiresIn: this.config.get('JWT_REFRESH_EXPIRES_IN') ?? '7d',
    });

    (res as any).cookie('refresh_token', refreshToken, {
      httpOnly: true,
      secure: this.config.get('NODE_ENV') === 'production',
      sameSite: 'lax',
      maxAge: 7 * 24 * 60 * 60 * 1000,
      path: '/',
    });

    return { accessToken, user: { id: user.id, name: user.name, email: user.email, role: user.role } };
  }

  async refresh(refreshToken: string, res: { cookie: Function }) {
    let payload: any;
    try {
      payload = this.jwt.verify(refreshToken, {
        secret: this.config.get('JWT_REFRESH_SECRET'),
      });
    } catch {
      throw new UnauthorizedException('Invalid refresh token');
    }

    const user = await this.prisma.user.findUnique({ where: { id: payload.sub } });
    if (!user || user.status !== 'active') throw new UnauthorizedException();
    // Sessions revoked (password change / suspend / role change) since issue.
    if ((payload.tv ?? 0) !== user.token_version) throw new UnauthorizedException('Session expired');
    await this.workLock.assertMayUseApp(user);

    const newPayload = {
      sub: user.id,
      companyId: user.company_id,
      role: user.role,
      email: user.email,
      tv: user.token_version,
    };

    const accessToken = this.jwt.sign(newPayload, {
      secret: this.config.get('JWT_SECRET'),
      expiresIn: this.config.get('JWT_EXPIRES_IN') ?? '7d',
    });

    const newRefresh = this.jwt.sign(newPayload, {
      secret: this.config.get('JWT_REFRESH_SECRET'),
      expiresIn: this.config.get('JWT_REFRESH_EXPIRES_IN') ?? '7d',
    });

    (res as any).cookie('refresh_token', newRefresh, {
      httpOnly: true,
      secure: this.config.get('NODE_ENV') === 'production',
      sameSite: 'lax',
      maxAge: 7 * 24 * 60 * 60 * 1000,
      path: '/',
    });

    return {
      accessToken,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    };
  }

  logout(res: { clearCookie: Function }) {
    (res as any).clearCookie('refresh_token', { path: '/' });
    return { message: 'Logged out' };
  }

  async forgotPassword(email: string) {
    const user = await this.prisma.user.findUnique({ where: { email: email.trim().toLowerCase() } });
    // Always return the same message to prevent email enumeration
    if (!user) return { message: 'If that email exists, a reset link has been sent.' };

    const token = uuidv4();
    const expiresAt = Date.now() + RESET_TOKEN_TTL_MS;
    await this.prisma.user.update({
      where: { id: user.id },
      // expiry is embedded so the emailed link ("expires in 1 hour") is
      // actually enforced, not just stated
      data: { totp_secret: `reset:${token}:${expiresAt}` },
    });

    await this.sendPasswordResetEmail(email, user.name, token);
    return { message: 'If that email exists, a reset link has been sent.' };
  }

  async resetPassword(token: string, newPassword: string) {
    const user = await this.prisma.user.findFirst({
      where: { totp_secret: { startsWith: `reset:${token}:` } },
    });
    if (!user || !this.isTokenLive(user.totp_secret)) {
      throw new BadRequestException('Invalid or expired reset token');
    }

    const hash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
    await this.prisma.user.update({
      where: { id: user.id },
      // Using an emailed link also proves the address is theirs.
      data: {
        password_hash: hash,
        totp_secret: null,
        token_version: { increment: 1 },
        email_verified_at: user.email_verified_at ?? new Date(),
      },
    });

    return { message: 'Password reset successfully' };
  }

  /**
   * Reads the trailing `:<epochMs>` off a `totp_secret` value written by
   * verifyEmail/forgotPassword (`token:expiresAt` or `reset:token:expiresAt`)
   * and checks it hasn't passed. Malformed/missing expiry = not live.
   */
  private isTokenLive(storedValue: string | null): boolean {
    if (!storedValue) return false;
    const expiresAt = Number(storedValue.slice(storedValue.lastIndexOf(':') + 1));
    return Number.isFinite(expiresAt) && Date.now() < expiresAt;
  }

  // 2FA scaffold — not enforced in v1
  async setup2fa(userId: number) {
    const secret = uuidv4(); // Placeholder — real TOTP uses speakeasy
    await this.prisma.user.update({
      where: { id: userId },
      data: { totp_secret: secret },
    });
    return { secret, message: '2FA setup initiated (full TOTP enforcement in Phase 2)' };
  }

  async verify2fa(_userId: number, _code: string) {
    return { message: '2FA verify scaffold — not enforced in v1' };
  }

  async getMe(userId: number) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        status: true,
        company_id: true,
        created_at: true,
        attendance_tracked: true,
        company: {
          select: {
            id: true,
            company_name: true,
            logo_url: true,
            activation_status: true,
            timezone: true,
            motion_default: true,
            ui_design: true,
            invoice_import_enabled: true,
            invoice_import_format: true,
          },
        },
      },
    });
    if (!user) throw new NotFoundException('User not found');
    // Additive: expose company identity for navbar/branding. Map
    // company_name → name so the frontend has a stable shape.
    const { company, attendance_tracked, ...rest } = user;
    // Effective module feature flags (plan ∧ tenant, with super-admin override)
    // so the sidebar/layout can gate the Content/PR nav. Resolved via the
    // shared FeatureService; parallel to keep /auth/me snappy.
    // ONE cached read of every super-admin module grant (FeatureService).
    const modules = company ? await this.feature.modules(company.id) : null;
    const contentEnabled = !!modules?.content;
    const prEnabled = !!modules?.pr;
    const inventoryEnabled = !!modules?.inventory;
    // Roles & access v2: effective permissions drive nav, buttons and home page.
    const acc = await this.accessSvc.forUserId(user.id);
    // `users.attendance_tracked` is what attendance itself obeys, so it wins over the template.
    const access = acc && { ...acc, settings: { ...acc.settings, tracked: attendance_tracked !== false } };
    return {
      ...rest,
      access,
      company: company
        ? {
            id: company.id,
            name: company.company_name,
            logo_url: company.logo_url,
            activation_status: company.activation_status,
            timezone: company.timezone,
            // Motion system: workspace default for UI animations (null = full).
            motion_default: company.motion_default,
            // App design the super-admin assigned ('new' = redesigned app).
            design: company.ui_design === 'new' ? 'new' : 'legacy',
            // Invoice-import gate: enabled = show the Settings option; format
            // null while enabled = "contact CodesApp to configure your format".
            invoiceImportEnabled: company.invoice_import_enabled,
            invoiceImportConfigured: !!company.invoice_import_format,
            // Content/PR/Inventory module gates (effective).
            contentEnabled,
            prEnabled,
            inventoryEnabled,
            // Every super-admin module grant: { growth, attendance, payroll, … }.
            modules,
          }
        : null,
    };
  }

  /**
   * Update the tenant's company timezone (IANA name).
   * Owner/admin only — enforced at the controller via RolesGuard.
   * Validates the name against Intl.supportedValuesOf to reject typos.
   */
  async updateCompanyTimezone(companyId: number, timezone: string | null) {
    if (timezone !== null) {
      const tz = timezone.trim();
      if (!tz) {
        throw new BadRequestException('Timezone cannot be empty');
      }
      // Validate via Intl — throws RangeError on invalid IANA name.
      try {
        new Intl.DateTimeFormat('en-US', { timeZone: tz }).format(new Date());
      } catch {
        throw new BadRequestException(
          `Invalid IANA timezone name: "${tz}". Use e.g. "Asia/Karachi".`,
        );
      }
      timezone = tz;
    }
    await this.prisma.company.update({
      where: { id: companyId },
      data: { timezone },
    });
    return { timezone };
  }

  async updateProfile(userId: number, name: string) {
    const trimmed = name.trim();
    if (trimmed.length < 2) {
      throw new BadRequestException('Name must be at least 2 characters');
    }
    const user = await this.prisma.user.update({
      where: { id: userId },
      data: { name: trimmed },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        status: true,
        company_id: true,
      },
    });
    return user;
  }

  async changePassword(
    userId: number,
    currentPassword: string,
    newPassword: string,
    res?: { cookie: Function },
  ) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found');
    const ok = await bcrypt.compare(currentPassword, user.password_hash);
    if (!ok) throw new BadRequestException('Current password is incorrect');
    if (newPassword.length < 8) {
      throw new BadRequestException(
        'New password must be at least 8 characters',
      );
    }
    const password_hash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
    // Bump the session version: every OTHER session (other browsers/phones)
    // is signed out on its next request. This session gets fresh tokens.
    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: { password_hash, token_version: { increment: 1 } },
    });
    let accessToken: string | undefined;
    if (res) {
      const payload = {
        sub: updated.id,
        companyId: updated.company_id,
        role: updated.role,
        email: updated.email,
        tv: updated.token_version,
      };
      accessToken = this.jwt.sign(payload, {
        secret: this.config.get('JWT_SECRET'),
        expiresIn: this.config.get('JWT_EXPIRES_IN') ?? '7d',
      });
      const refresh = this.jwt.sign(payload, {
        secret: this.config.get('JWT_REFRESH_SECRET'),
        expiresIn: this.config.get('JWT_REFRESH_EXPIRES_IN') ?? '7d',
      });
      (res as any).cookie('refresh_token', refresh, {
        httpOnly: true,
        secure: this.config.get('NODE_ENV') === 'production',
        sameSite: 'lax',
        maxAge: 7 * 24 * 60 * 60 * 1000,
        path: '/',
      });
    }
    return { message: 'Password changed. Other devices were signed out.', accessToken };
  }

  /**
   * Unified send: uses the Resend HTTP API when RESEND_API_KEY is set
   * (no SMTP — works on shared hosting that blocks/garbles SMTP AUTH),
   * otherwise falls back to nodemailer SMTP. Never throws.
   */
  private async send(to: string, subject: string, html: string) {
    const from =
      this.config.get<string>('SMTP_FROM') ?? 'no-reply@codentra.pk';
    const resendKey = this.config.get<string>('RESEND_API_KEY');
    try {
      if (resendKey) {
        await this.sendViaResend(resendKey, from, to, subject, html);
      } else {
        await this.mailer.sendMail({ from, to, subject, html });
      }
    } catch (e) {
      this.logger.error(
        `Email to ${to} ("${subject}") failed: ${
          e instanceof Error ? e.message : String(e)
        }`,
      );
    }
  }

  private sendViaResend(
    apiKey: string,
    from: string,
    to: string,
    subject: string,
    html: string,
  ): Promise<void> {
    const payload = JSON.stringify({ from, to: [to], subject, html });
    return new Promise<void>((resolve, reject) => {
      const req = https.request(
        {
          hostname: 'api.resend.com',
          path: '/emails',
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`,
            'Content-Length': Buffer.byteLength(payload),
          },
        },
        (res) => {
          let data = '';
          res.on('data', (d) => (data += d));
          res.on('end', () => {
            const code = res.statusCode ?? 0;
            if (code >= 200 && code < 300) resolve();
            else reject(new Error(`Resend HTTP ${code}: ${data}`));
          });
        },
      );
      req.on('error', reject);
      req.setTimeout(10000, () =>
        req.destroy(new Error('Resend request timeout')),
      );
      req.write(payload);
      req.end();
    });
  }

  private async sendVerificationEmail(email: string, name: string, token: string) {
    const appUrl = this.config.get('APP_URL') ?? 'http://localhost:3000';
    const link = `${appUrl}/verify-email?token=${token}`;

    await this.send(
      email,
      'Verify your CodesApp account',
      `
        <h2>Hello ${escapeHtml(name)},</h2>
        <p>Thanks for signing up for CodesApp. Please confirm your email address:</p>
        <p><a href="${link}" style="background:#25D366;color:#fff;padding:10px 20px;border-radius:5px;text-decoration:none;">Verify Email</a></p>
        <p>Or copy this link: ${link}</p>
        <p>This link is valid for 24 hours.</p>
      `,
    );
  }

  private async sendPasswordResetEmail(email: string, name: string, token: string) {
    const appUrl = this.config.get('APP_URL') ?? 'http://localhost:3000';
    const link = `${appUrl}/reset-password?token=${token}`;

    await this.send(
      email,
      'Reset your CodesApp password',
      `
        <h2>Hello ${escapeHtml(name)},</h2>
        <p>You requested a password reset. Click the link below:</p>
        <p><a href="${link}" style="background:#25D366;color:#fff;padding:10px 20px;border-radius:5px;text-decoration:none;">Reset Password</a></p>
        <p>Or copy this link: ${link}</p>
        <p>This link expires in 1 hour.</p>
      `,
    );
  }
}
