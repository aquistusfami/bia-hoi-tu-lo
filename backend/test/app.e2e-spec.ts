import { Test } from '@nestjs/testing';
import { type INestApplication, StandardSchemaValidationPipe } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import '../src/load-env.js';
import { AppModule } from '../src/app.module.js';

// Cần CSDL đã migrate và seed: docker compose up -d db, rồi npx prisma migrate deploy && npx prisma db seed.
describe('Đăng nhập qua HTTP (UC-G01, BR-G01)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new StandardSchemaValidationPipe());
    await app.init();
  });

  afterAll(() => app.close());

  it('chưa đăng nhập thì mọi route bị chặn', () => request(app.getHttpServer()).get('/api/auth/me').expect(401));

  it('đăng nhập rồi gọi route cần đăng nhập', async () => {
    const login = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ username: 'quanca01', password: process.env.SEED_PASSWORD || 'Bia@2026' })
      .expect(200);
    const me = await request(app.getHttpServer())
      .get('/api/auth/me')
      .set('authorization', `Bearer ${login.body.accessToken}`)
      .expect(200);
    expect(me.body).toMatchObject({ username: 'quanca01', role: 'QUAN_CA' });
  });

  it('A1: thiếu thông tin trả 400', () =>
    request(app.getHttpServer()).post('/api/auth/login').send({ username: '', password: '' }).expect(400));
});
