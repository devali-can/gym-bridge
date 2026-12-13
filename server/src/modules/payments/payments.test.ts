import request from 'supertest';
import { afterAll, beforeEach, expect, it } from 'vitest';
import { z } from 'zod';
import { app } from '../../app';
import { pool } from '../../config/db';
import { loginAs, resetDb } from '../../test/helpers';

const adminEmail = 'admin.a@gymbridge.test';
const paymentInput = { amount: 125.25, method: 'cash' };

const paymentSchema = z.strictObject({
  paymentId: z.uuid(),
  gymId: z.uuid(),
  membershipId: z.uuid(),
  amount: z.number(),
  paidAt: z.iso.datetime(),
  method: z.string(),
});
const paymentResponse = z.strictObject({ payment: paymentSchema });
const listResponse = z.strictObject({ payments: z.array(paymentSchema) });

beforeEach(resetDb);

afterAll(async () => {
  await pool.end();
});

async function fixture(email: string) {
  const { rows } = await pool.query<{ membershipId: string; gymId: string; memberId: string }>(
    `SELECT membership.membership_id AS "membershipId", membership.gym_id AS "gymId",
            membership.member_id AS "memberId"
     FROM membership JOIN app_user
       ON app_user.user_id = membership.member_id AND app_user.gym_id = membership.gym_id
     WHERE app_user.email = $1`,
    [email],
  );
  if (!rows[0]) throw new Error(`Missing seed membership for ${email}`);
  return rows[0];
}

it('refuses to read or pay a membership from another gym', async () => {
  const { membershipId } = await fixture('member1.b@gymbridge.test');
  const token = await loginAs(app, adminEmail);
  const path = `/memberships/${membershipId}/payments`;
  const get = await request(app).get(path).set('Authorization', `Bearer ${token}`).expect(404);
  const post = await request(app).post(path).set('Authorization', `Bearer ${token}`)
    .send(paymentInput).expect(404);

  expect(get.body).toEqual({ error: { code: 'NOT_FOUND', message: expect.any(String) } });
  expect(post.body).toEqual(get.body);
});

it('stores a payment only on the target membership and defaults paidAt to now', async () => {
  const { membershipId, gymId } = await fixture('member1.a@gymbridge.test');
  const other = await fixture('member2.a@gymbridge.test');
  const token = await loginAs(app, adminEmail);
  const path = `/memberships/${membershipId}/payments`;
  const created = await request(app).post(path).set('Authorization', `Bearer ${token}`)
    .send(paymentInput).expect(201);
  const { payment } = paymentResponse.parse(created.body);
  expect(payment).toMatchObject({ ...paymentInput, membershipId, gymId });
  expect(Math.abs(Date.now() - Date.parse(payment.paidAt))).toBeLessThan(10_000);

  const list = await request(app).get(path).set('Authorization', `Bearer ${token}`).expect(200);
  expect(listResponse.parse(list.body).payments).toContainEqual(payment);
  const otherList = await request(app).get(`/memberships/${other.membershipId}/payments`)
    .set('Authorization', `Bearer ${token}`).expect(200);
  expect(listResponse.parse(otherList.body).payments).toMatchObject([{ membershipId: other.membershipId }]);
});

it('lists an empty history and accepts an explicit paidAt', async () => {
  const { memberId } = await fixture('member1.a@gymbridge.test');
  const token = await loginAs(app, adminEmail);
  const created = await request(app).post('/memberships').set('Authorization', `Bearer ${token}`)
    .send({ memberId, package: 'Monthly', startDate: '2026-01-01', endDate: '2026-01-31' }).expect(201);
  const { membership } = z.object({ membership: z.object({ membershipId: z.uuid() }) }).parse(created.body);
  const path = `/memberships/${membership.membershipId}/payments`;
  const empty = await request(app).get(path).set('Authorization', `Bearer ${token}`).expect(200);
  expect(empty.body).toEqual({ payments: [] });

  const paidAt = '2026-01-15T12:30:00+03:00';
  const response = await request(app).post(path).set('Authorization', `Bearer ${token}`)
    .send({ ...paymentInput, paidAt }).expect(201);
  expect(paymentResponse.parse(response.body).payment.paidAt).toBe('2026-01-15T09:30:00.000Z');
});

it.each([0, -1, 100_000_000])('rejects unsupported payment amount %s', async (amount) => {
  const { membershipId } = await fixture('member1.a@gymbridge.test');
  const token = await loginAs(app, adminEmail);
  const response = await request(app).post(`/memberships/${membershipId}/payments`)
    .set('Authorization', `Bearer ${token}`).send({ ...paymentInput, amount }).expect(400);
  expect(response.body).toEqual({ error: { code: 'VALIDATION', message: expect.any(String) } });
});
