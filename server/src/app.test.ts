import request from 'supertest';
import { expect, it } from 'vitest';
import { app } from './app';

it('returns OK from GET /health', async () => {
  const response = await request(app).get('/health').expect(200);

  expect(response.body).toEqual({ ok: true });
});
