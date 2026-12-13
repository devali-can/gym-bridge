import request, { type Response } from 'supertest';
import { afterAll, beforeEach, expect, it } from 'vitest';
import { z } from 'zod';
import { app } from '../../app';
import { pool } from '../../config/db';
import { loginAs, resetDb } from '../../test/helpers';
import type { ErrorCode } from '../../types';

const adminEmail = 'admin.a@gymbridge.test';
const memberEmail = 'member1.a@gymbridge.test';
const membershipInput = { package: 'Quarterly', startDate: '2026-01-01', endDate: '2026-03-31' };

const membershipSchema = z.strictObject({
  membershipId: z.uuid(),
  gymId: z.uuid(),
  memberId: z.uuid(),
  package: z.string(),
  startDate: z.iso.date(),
  endDate: z.iso.date(),
  status: z.enum(['ACTIVE', 'EXPIRED', 'SUSPENDED']),
});
const membershipResponse = z.strictObject({ membership: membershipSchema });
const listResponse = z.strictObject({ memberships: z.array(membershipSchema) });

beforeEach(resetDb);

afterAll(async () => {
  await pool.end();
});

async function fixture(email: string) {
  const { rows } = await pool.query<{ gymId: string; userId: string; membershipId: string | null }>(
    `SELECT app_user.gym_id AS "gymId", app_user.user_id AS "userId",
            membership.membership_id AS "membershipId"
     FROM app_user LEFT JOIN membership
       ON membership.gym_id = app_user.gym_id AND membership.member_id = app_user.user_id
     WHERE app_user.email = $1`,
    [email],
  );
  if (!rows[0]) throw new Error(`Missing seed user ${email}`);
  return rows[0];
}

function expectError(response: Response, code: ErrorCode): void {
  expect(response.body).toEqual({ error: { code, message: expect.any(String) } });
}

it('lists only the admin’s gym and refuses to patch a foreign membership', async () => {
  const own = await fixture(memberEmail);
  const foreign = await fixture('member1.b@gymbridge.test');
  const token = await loginAs(app, adminEmail);
  const list = await request(app)
    .get('/memberships').set('Authorization', `Bearer ${token}`).expect(200);
  const { memberships } = listResponse.parse(list.body);
  expect(memberships).toHaveLength(6);
  expect(new Set(memberships.map(({ gymId }) => gymId))).toEqual(new Set([own.gymId]));

  const patch = await request(app)
    .patch(`/memberships/${foreign.membershipId}`).set('Authorization', `Bearer ${token}`)
    .send({ status: 'SUSPENDED' }).expect(404);
  expectError(patch, 'NOT_FOUND');
});

it('lists only the authenticated member’s memberships', async () => {
  const own = await fixture(memberEmail);
  const token = await loginAs(app, memberEmail);
  const response = await request(app)
    .get('/memberships').set('Authorization', `Bearer ${token}`).expect(200);
  const { memberships } = listResponse.parse(response.body);
  expect(memberships).toMatchObject([
    { membershipId: own.membershipId, gymId: own.gymId, memberId: own.userId },
  ]);
});

it.each(['member1.b@gymbridge.test', 'trainer.a@gymbridge.test'])(
  'returns not found when creating for an ineligible user %s',
  async (email) => {
    const { userId: memberId } = await fixture(email);
    const token = await loginAs(app, adminEmail);
    const response = await request(app)
      .post('/memberships').set('Authorization', `Bearer ${token}`)
      .send({ ...membershipInput, memberId }).expect(404);
    expectError(response, 'NOT_FOUND');
  },
);

it('forbids a member from creating a membership', async () => {
  const { userId: memberId } = await fixture(memberEmail);
  const token = await loginAs(app, memberEmail);
  const response = await request(app)
    .post('/memberships').set('Authorization', `Bearer ${token}`)
    .send({ ...membershipInput, memberId }).expect(403);
  expectError(response, 'FORBIDDEN');
});

it('rejects end dates before start dates on create', async () => {
  const { userId: memberId } = await fixture(memberEmail);
  const token = await loginAs(app, adminEmail);
  const response = await request(app)
    .post('/memberships').set('Authorization', `Bearer ${token}`)
    .send({ ...membershipInput, memberId, endDate: '2025-12-31' }).expect(400);
  expectError(response, 'VALIDATION');
});

it('checks partial date changes against stored dates and keeps omitted fields', async () => {
  const { userId: memberId, gymId } = await fixture(memberEmail);
  const token = await loginAs(app, adminEmail);
  const authorization = `Bearer ${token}`;
  const created = await request(app).post('/memberships').set('Authorization', authorization)
    .send({ ...membershipInput, memberId }).expect(201);
  const { membership } = membershipResponse.parse(created.body);
  expect(membership).toMatchObject({ ...membershipInput, memberId, gymId, status: 'ACTIVE' });

  const path = `/memberships/${membership.membershipId}`;
  const invalidEndDate = await request(app).patch(path).set('Authorization', authorization)
    .send({ endDate: '2025-12-31' }).expect(400);
  expectError(invalidEndDate, 'VALIDATION');
  const invalidStartDate = await request(app).patch(path).set('Authorization', authorization)
    .send({ startDate: '2026-04-01' }).expect(400);
  expectError(invalidStartDate, 'VALIDATION');

  const patched = await request(app).patch(path).set('Authorization', authorization)
    .send({ endDate: '2026-04-30', status: 'SUSPENDED' }).expect(200);
  expect(membershipResponse.parse(patched.body).membership).toEqual({
    ...membership,
    endDate: '2026-04-30',
    status: 'SUSPENDED',
  });
});
