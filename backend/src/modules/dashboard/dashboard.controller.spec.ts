import { ValidationPipe, type INestApplication } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Test } from '@nestjs/testing';
import { RolesGuard } from '../../common/guards/roles.guard';
import { TenantGuard } from '../../common/guards/tenant.guard';
import { DashboardController } from './dashboard.controller';
import { DashboardService } from './dashboard.service';

// Over real HTTP with the app's own ValidationPipe: its conversions are what broke
// /dashboard/manager without a store.
describe('GET /dashboard/manager', () => {
  let app: INestApplication;
  let url: string;
  const manager = jest.fn().mockResolvedValue({ ok: true });

  beforeAll(async () => {
    const pass = { canActivate: (c: any) => ((c.switchToHttp().getRequest().user = { companyId: 3 }), true) };
    const mod = await Test.createTestingModule({
      controllers: [DashboardController],
      providers: [{ provide: DashboardService, useValue: { manager } }],
    })
      .overrideGuard(AuthGuard('jwt')).useValue(pass)
      .overrideGuard(TenantGuard).useValue(pass)
      .overrideGuard(RolesGuard).useValue(pass)
      .compile();
    app = mod.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.listen(0);
    url = `http://127.0.0.1:${app.getHttpServer().address().port}/dashboard/manager`;
  });
  afterAll(() => app.close());

  it.each([
    ['', undefined],
    ['?storeId=2', 2],
    ['?storeId=', undefined],
    ['?storeId=abc', undefined],
  ])('%s → store %s', async (query, store) => {
    const r = await fetch(url + query);
    expect(r.status).toBe(200);
    expect(manager.mock.calls.at(-1)?.[3]).toBe(store);
  });
});
