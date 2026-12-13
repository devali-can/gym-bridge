import type { Express } from 'express';
import request from 'supertest';
import { z } from 'zod';
import { config } from '../config/env';
import { migrate } from '../db/migrate';
import { seedDb } from '../db/seed';

export async function resetDb(): Promise<void> {
  if (config.NODE_ENV !== 'test') {
    throw new Error('resetDb requires NODE_ENV=test.');
  }

  await migrate();
  await seedDb();
}

export async function loginAs(app: Express, email: string): Promise<string> {
  const response = await request(app)
    .post('/auth/login')
    .send({ email, password: 'Passw0rd!' })
    .expect(200);
  return z.object({ token: z.string().min(1) }).parse(response.body).token;
}
