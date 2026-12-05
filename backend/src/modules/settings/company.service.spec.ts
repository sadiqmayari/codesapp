import { BadRequestException } from '@nestjs/common';
import { CompanyService } from './company.service';
import { PrismaService } from '../../prisma/prisma.service';
import { MediaService } from '../../common/services/media.service';

function build() {
  const updated: Record<string, unknown>[] = [];
  const prisma = {
    company: {
      update: jest.fn().mockImplementation((args: { data: object }) => {
        updated.push(args.data as Record<string, unknown>);
        return Promise.resolve({ id: 1, ...args.data });
      }),
    },
    auditLog: { create: jest.fn().mockResolvedValue({}) },
  } as unknown as PrismaService;
  const media = {
    saveBrandingLogo: jest
      .fn()
      .mockReturnValue({ webPath: '/storage/branding/1/logo.png' }),
    deleteBrandingLogos: jest.fn(),
  } as unknown as MediaService;
  const emitToCompany = jest.fn();
  const moduleRef = { get: jest.fn().mockReturnValue({ emitToCompany }) };
  const service = new CompanyService(prisma, media, moduleRef as never);
  return { service, prisma, media, updated };
}

describe('CompanyService.uploadLogo', () => {
  it('rejects an oversized file with 400', async () => {
    const { service } = build();
    await expect(
      service.uploadLogo(1, {
        buffer: Buffer.alloc(10),
        mimetype: 'image/png',
        size: 3 * 1024 * 1024,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects a disallowed mime type with 400', async () => {
    const { service } = build();
    await expect(
      service.uploadLogo(1, {
        buffer: Buffer.alloc(10),
        mimetype: 'application/pdf',
        size: 100,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects a missing file with 400', async () => {
    const { service } = build();
    await expect(service.uploadLogo(1, undefined)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('persists the web path on companies.logo_url (happy path)', async () => {
    const { service, updated } = build();
    const res = await service.uploadLogo(1, {
      buffer: Buffer.from('x'),
      mimetype: 'image/png',
      size: 100,
    });
    expect(res).toEqual({ logo_url: '/storage/branding/1/logo.png' });
    expect(updated[0]).toEqual({ logo_url: '/storage/branding/1/logo.png' });
  });
});

describe('CompanyService.deleteLogo', () => {
  it('nulls logo_url and best-effort deletes files', async () => {
    const { service, updated, media } = build();
    const res = await service.deleteLogo(1);
    expect(res).toEqual({ logo_url: null });
    expect(updated[0]).toEqual({ logo_url: null });
    expect(media.deleteBrandingLogos).toHaveBeenCalledWith(1);
  });
});

describe('CompanyService.setMotionDefault', () => {
  it('saves a valid level', async () => {
    const { service, updated } = build();
    await expect(service.setMotionDefault(1, 'reduced', 9)).resolves.toEqual({
      motion_default: 'reduced',
    });
    expect(updated[0]).toEqual({ motion_default: 'reduced' });
  });

  it('null clears back to the default', async () => {
    const { service, updated } = build();
    await service.setMotionDefault(1, null);
    expect(updated[0]).toEqual({ motion_default: null });
  });

  it('rejects an unknown level with 400', async () => {
    const { service } = build();
    await expect(
      service.setMotionDefault(1, 'wild' as never),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
