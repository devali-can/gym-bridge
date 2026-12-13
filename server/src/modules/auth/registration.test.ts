import { createHmac } from 'node:crypto';
import { sign } from 'jsonwebtoken';
import request from 'supertest';
import { afterAll, beforeEach, expect, it } from 'vitest';
import { z } from 'zod';
import { app } from '../../app';
import { pool } from '../../config/db';
import { config } from '../../config/env';
import { loginAs, resetDb } from '../../test/helpers';

const email = 'new-member@gymbridge.test';
const password = 'NewMember123!';
const invitationResponse = z.object({ invitation: z.string() });

beforeEach(resetDb);
afterAll(() => pool.end());

async function invite(adminToken: string) {
  const response = await request(app).post('/users/invitations')
    .set('Authorization', `Bearer ${adminToken}`).send({ email }).expect(201);
  return invitationResponse.parse(response.body).invitation;
}

function register(invitation: string, overrides: Record<string, string> = {}) {
  return request(app).post('/auth/register')
    .send({ name: 'New Member', email, password, invitation, ...overrides });
}

it('registers only a member in the inviting gym, even when the link is submitted twice', async () => {
  const admin = await loginAs(app, 'admin.a@gymbridge.test');
  const otherAdmin = await loginAs(app, 'admin.b@gymbridge.test');
  const account = await request(app).get('/auth/me').set('Authorization', `Bearer ${admin}`).expect(200);
  const { gymId } = z.object({ user: z.object({ gymId: z.uuid() }) }).parse(account.body).user;
  const invitation = await invite(admin);
  const responses = await Promise.all([register(invitation), register(invitation)]);
  expect(responses.map(({ status }) => status).sort()).toEqual([201, 409]);
  expect(responses.find(({ status }) => status === 201)?.body).toMatchObject({
    user: { name: 'New Member', email, role: 'MEMBER', gymId, assignedTrainerId: null },
  });
  for (const response of responses) {
    expect(response.text).not.toContain(password);
    expect(response.text).not.toMatch(/"(?:password|passwordHash|password_hash)"\s*:/);
  }
  await request(app).post('/auth/login').send({ email, password }).expect(200);
  const otherGym = await request(app).get('/users').set('Authorization', `Bearer ${otherAdmin}`).expect(200);
  expect(otherGym.text).not.toContain(email);
});

it('rejects token misuse, email mismatches, expired invitations, and caller-supplied access fields', async () => {
  const admin = await loginAs(app, 'admin.a@gymbridge.test');
  const { user } = z.object({ user: z.object({ gymId: z.uuid() }) }).parse(
    (await request(app).get('/auth/me').set('Authorization', `Bearer ${admin}`).expect(200)).body,
  );
  const audience = 'gymbridge:member-invitation';
  const key = createHmac('sha256', config.JWT_SECRET).update(audience).digest();
  const expired = sign({ gymId: user.gymId, email }, key, { audience, expiresIn: -1 });
  const invitation = await invite(admin);
  await register(admin).expect(400);
  await register(expired).expect(400);
  await register(invitation, { email: 'other@gymbridge.test' }).expect(400);
  await register(invitation, { role: 'GYM_ADMIN' }).expect(400);
  await register(invitation, { password: '🎱'.repeat(19) }).expect(400);
  await request(app).get('/auth/me').set('Authorization', `Bearer ${invitation}`).expect(401);
  await register(invitation).expect(201);
});

it('requires a gym administrator to issue an invitation', async () => {
  const member = await loginAs(app, 'member1.a@gymbridge.test');
  await request(app).post('/users/invitations').send({ email }).expect(401);
  await request(app).post('/users/invitations').set('Authorization', `Bearer ${member}`)
    .send({ email }).expect(403);
});
