import express, { Router } from 'express';
import { decode, sign, verify } from 'jsonwebtoken';
import { DatabaseError } from 'pg';
import request, { type Response } from 'supertest';
import { afterAll, beforeEach, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { app } from '../../app';
import { pool } from '../../config/db';
import { config } from '../../config/env';
import { authenticate, gymIdOf } from '../../middleware/authenticate';
import { errorHandler } from '../../middleware/errorHandler';
import { requireRole } from '../../middleware/requireRole';
import { loginAs, resetDb } from '../../test/helpers';
import type { ErrorCode } from '../../types';

const memberEmail = 'member1.a@gymbridge.test';
const password = 'Passw0rd!';

const loginResponseSchema = z.strictObject({
  token: z.string(),
  user: z.strictObject({
    userId: z.uuid(),
    gymId: z.uuid().nullable(),
    name: z.string(),
    email: z.email(),
    role: z.string(),
    assignedTrainerId: z.uuid().nullable(),
  }),
});

beforeEach(resetDb);

afterAll(async () => {
  await pool.end();
});

function expectNoCredentials(response: Response): void {
  expect(response.text).not.toMatch(/"(?:password|passwordHash|password_hash)"\s*:/);
  expect(response.text).not.toContain(password);
}

function expectError(response: Response, code: ErrorCode, message?: string): void {
  expect(response.body).toEqual({ error: { code, message: message ?? expect.any(String) } });
  expectNoCredentials(response);
}

function testApp(router: Router) {
  const isolated = express();
  isolated.use(router);
  isolated.use(errorHandler);
  return isolated;
}

it.each([
  ['platform@gymbridge.test', 'PLATFORM_ADMIN'],
  ['admin.a@gymbridge.test', 'GYM_ADMIN'],
  ['trainer.a@gymbridge.test', 'TRAINER'],
  [memberEmail, 'MEMBER'],
] as const)('logs in %s as %s', async (email, role) => {
  const response = await request(app).post('/auth/login').send({ email, password }).expect(200);
  const { token, user } = loginResponseSchema.parse(response.body);
  expect(user).toMatchObject({ email, role });
  expect(user.gymId === null).toBe(role === 'PLATFORM_ADMIN');

  const jwt = verify(token, config.JWT_SECRET, { algorithms: ['HS256'], complete: true });
  const claims = z.object({ iat: z.number(), exp: z.number() }).parse(jwt.payload);
  expect(jwt.payload).toEqual({
    sub: user.userId,
    role,
    gymId: user.gymId,
    iat: claims.iat,
    exp: claims.exp,
  });
  expect(claims.exp - claims.iat).toBe(8 * 60 * 60);
  expectNoCredentials(response);
});

it('returns the same error for a wrong password and an unknown email', async () => {
  const wrongPassword = await request(app)
    .post('/auth/login').send({ email: memberEmail, password: 'incorrect' }).expect(401);
  const unknownEmail = await request(app)
    .post('/auth/login').send({ email: 'missing@gymbridge.test', password }).expect(401);

  expectError(wrongPassword, 'UNAUTHENTICATED');
  expectError(unknownEmail, 'UNAUTHENTICATED');
  expect(wrongPassword.body).toEqual(unknownEmail.body);
});

it.each([memberEmail, 'platform@gymbridge.test'])('returns the current user for %s', async (email) => {
  const login = await request(app).post('/auth/login').send({ email, password }).expect(200);
  const { token, user } = loginResponseSchema.parse(login.body);
  const response = await request(app)
    .get('/auth/me').set('Authorization', `Bearer ${token}`).expect(200);

  expect(response.body).toEqual({ user });
  expectNoCredentials(response);
});

it('rejects a missing token', async () => {
  const response = await request(app).get('/auth/me').expect(401);
  expectError(response, 'UNAUTHENTICATED');
});

it('rejects a tampered token', async () => {
  const token = await loginAs(app, memberEmail);
  const [header, payload, signature] = token.split('.');
  const first = signature[0] === 'A' ? 'B' : 'A';
  const tampered = `${header}.${payload}.${first}${signature.slice(1)}`;

  const response = await request(app)
    .get('/auth/me').set('Authorization', `Bearer ${tampered}`).expect(401);
  expectError(response, 'UNAUTHENTICATED');
});

it('rejects an expired token for an existing user', async () => {
  const token = await loginAs(app, memberEmail);
  const claims = z.object({ sub: z.uuid(), gymId: z.uuid() }).parse(decode(token));
  const expired = sign({ role: 'MEMBER', gymId: claims.gymId }, config.JWT_SECRET, {
    algorithm: 'HS256',
    subject: claims.sub,
    expiresIn: -1,
  });

  const response = await request(app)
    .get('/auth/me').set('Authorization', `Bearer ${expired}`).expect(401);
  expectError(response, 'UNAUTHENTICATED');
});

it('returns forbidden when the authenticated role is excluded', async () => {
  const router = Router();
  router.get('/protected', authenticate, requireRole('GYM_ADMIN'), (_req, res) => {
    res.sendStatus(204);
  });
  const token = await loginAs(app, memberEmail);
  const response = await request(testApp(router))
    .get('/protected').set('Authorization', `Bearer ${token}`).expect(403);
  expectError(response, 'FORBIDDEN');
});

it('requires a gym for tenant handlers', async () => {
  const router = Router();
  router.get('/tenant-only', authenticate, (req, res) => {
    res.json({ gymId: gymIdOf(req) });
  });
  const token = await loginAs(app, 'platform@gymbridge.test');
  const response = await request(testApp(router))
    .get('/tenant-only').set('Authorization', `Bearer ${token}`).expect(403);
  expectError(response, 'FORBIDDEN');
});

it('returns validation for malformed JSON without echoing the body', async () => {
  const response = await request(app)
    .post('/auth/login').type('json').send(`{"password":"${password}"`).expect(400);
  expectError(response, 'VALIDATION');
});

it('returns validation for an invalid login body', async () => {
  const response = await request(app).post('/auth/login').send({ email: memberEmail }).expect(400);
  expectError(response, 'VALIDATION');
});

it('returns not found for an unknown route', async () => {
  const response = await request(app).get('/unknown').expect(404);
  expectError(response, 'NOT_FOUND');
});

it.each([
  ['23505', 409, 'CONFLICT'],
  ['23514', 400, 'VALIDATION'],
  ['23503', 400, 'VALIDATION'],
] as const)('maps PostgreSQL error %s', async (sqlState, status, errorCode) => {
  const router = Router();
  router.get('/constraint', () => {
    const error = new DatabaseError('Private database error', 0, 'error');
    error.code = sqlState;
    throw error;
  });
  const response = await request(testApp(router)).get('/constraint').expect(status);
  expectError(response, errorCode);
  expect(response.text).not.toContain('Private database error');
});

it('logs unexpected errors and returns a generic internal error', async () => {
  const error = new Error('Private diagnostic');
  const router = Router();
  router.get('/unexpected', async () => {
    throw error;
  });
  const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  try {
    const response = await request(testApp(router)).get('/unexpected').expect(500);
    expectError(response, 'INTERNAL', 'Internal error');
    expect(log).toHaveBeenCalledWith(error);
  } finally {
    log.mockRestore();
  }
});
