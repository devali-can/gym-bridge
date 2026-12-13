import request, { type Response } from 'supertest';
import { afterAll, beforeEach, expect, it } from 'vitest';
import { z } from 'zod';
import { app } from '../../app';
import { pool } from '../../config/db';
import { loginAs, resetDb } from '../../test/helpers';
import type { EligibilityReason } from '../../types';

const adminEmail = 'admin.a@gymbridge.test';
const trainerEmail = 'trainer.a@gymbridge.test';
const memberEmail = (number: number) => `member${number}.a@gymbridge.test`;

const bookingSchema = z.strictObject({
  bookingId: z.uuid(),
  gymId: z.uuid(),
  classId: z.uuid(),
  memberId: z.uuid(),
  status: z.enum(['CONFIRMED', 'WAITLISTED', 'CANCELLED']),
  createdAt: z.iso.datetime(),
  queuedAt: z.iso.datetime().nullable(),
});
const bookingResponse = z.strictObject({ booking: bookingSchema });
const cancelResponse = bookingResponse.extend({ promoted: bookingSchema.nullable() });
const rosterResponse = z.strictObject({
  bookings: z.array(bookingSchema.extend({ memberName: z.string() })),
});

let classId: string;

beforeEach(async () => {
  await resetDb();
  const { rows } = await pool.query<{ classId: string }>(
    `SELECT group_class.class_id AS "classId" FROM group_class
     JOIN app_user ON app_user.gym_id = group_class.gym_id AND app_user.user_id = group_class.trainer_id
     WHERE group_class.name = $1 AND app_user.email = $2`,
    ['Spin Capacity-1', trainerEmail],
  );
  classId = rows[0].classId;
});

afterAll(async () => {
  await pool.end();
});

function book(token: string) {
  return request(app).post(`/classes/${classId}/book`).set('Authorization', `Bearer ${token}`);
}

async function bookAs(number: number) {
  const token = await loginAs(app, memberEmail(number));
  const response = await book(token).expect(201);
  return { token, booking: bookingResponse.parse(response.body).booking };
}

function cancel(token: string, bookingId: string) {
  return request(app).delete(`/bookings/${bookingId}`).set('Authorization', `Bearer ${token}`);
}

function roster(token: string) {
  return request(app).get(`/classes/${classId}/roster`).set('Authorization', `Bearer ${token}`);
}

function expectIneligible(response: Response, reason: EligibilityReason): void {
  expect(response.body).toEqual({
    error: { code: 'NOT_ELIGIBLE', message: expect.any(String), details: { reason } },
  });
}

it('confirms the first booking, waitlists the next, and lists only the caller’s bookings', async () => {
  const first = await bookAs(1);
  const second = await bookAs(2);
  expect(first.booking).toMatchObject({ status: 'CONFIRMED', classId, queuedAt: null });
  expect(second.booking).toMatchObject({ status: 'WAITLISTED', classId, queuedAt: expect.any(String) });

  const mine = await request(app).get('/bookings/mine').set('Authorization', `Bearer ${first.token}`).expect(200);
  expect(mine.body).toEqual({
    bookings: [{ ...first.booking, className: 'Spin Capacity-1', startTime: expect.any(String) }],
  });
});

it('keeps the class within capacity when two members book concurrently', async () => {
  const first = await loginAs(app, memberEmail(1));
  const second = await loginAs(app, memberEmail(2));
  const responses = await Promise.all([book(first).expect(201), book(second).expect(201)]);
  const statuses = responses.map((response) => bookingResponse.parse(response.body).booking.status);
  expect(statuses.sort()).toEqual(['CONFIRMED', 'WAITLISTED']);
});

it('rejects duplicate bookings and checks membership before duplicates', async () => {
  const { token, booking } = await bookAs(1);
  expectIneligible(await book(token).expect(409), 'DUPLICATE_ACTIVE_BOOKING');

  await pool.query('UPDATE membership SET status = $3 WHERE gym_id = $1 AND member_id = $2', [
    booking.gymId, booking.memberId, 'EXPIRED',
  ]);
  expectIneligible(await book(token).expect(409), 'NO_ACTIVE_MEMBERSHIP');
});

it('rejects an expired member and checks class status before membership', async () => {
  const member = await loginAs(app, memberEmail(6));
  expectIneligible(await book(member).expect(409), 'NO_ACTIVE_MEMBERSHIP');

  const admin = await loginAs(app, adminEmail);
  await request(app).patch(`/classes/${classId}`).set('Authorization', `Bearer ${admin}`)
    .send({ status: 'CLOSED' }).expect(200);
  expectIneligible(await book(member).expect(409), 'CLASS_CLOSED');
});

it('requires an active membership covering the class date', async () => {
  const member = await loginAs(app, memberEmail(1));
  await pool.query(
    `UPDATE membership SET end_date = CURRENT_DATE
     FROM app_user WHERE membership.gym_id = app_user.gym_id
       AND membership.member_id = app_user.user_id AND app_user.email = $1`,
    [memberEmail(1)],
  );
  expectIneligible(await book(member).expect(409), 'NO_ACTIVE_MEMBERSHIP');
});

it('promotes the oldest waitlisted booking when a confirmed booking is cancelled', async () => {
  const first = await bookAs(1);
  const second = await bookAs(2);
  const third = await bookAs(3);
  const response = await cancel(first.token, first.booking.bookingId).expect(200);
  const result = cancelResponse.parse(response.body);
  expect(result.booking).toEqual({ ...first.booking, status: 'CANCELLED' });
  expect(result.promoted).toEqual({ ...second.booking, status: 'CONFIRMED' });

  const admin = await loginAs(app, adminEmail);
  const remaining = rosterResponse.parse((await roster(admin).expect(200)).body).bookings;
  expect(remaining.map(({ bookingId, status }) => ({ bookingId, status }))).toEqual([
    { bookingId: second.booking.bookingId, status: 'CONFIRMED' },
    { bookingId: third.booking.bookingId, status: 'WAITLISTED' },
  ]);
});

it('breaks a queuedAt tie by bookingId', async () => {
  const first = await bookAs(1);
  const second = await bookAs(2);
  const third = await bookAs(3);
  const ids = [second.booking.bookingId, third.booking.bookingId].sort();
  await pool.query('UPDATE booking SET queued_at = now() WHERE booking_id = ANY($1::uuid[])', [ids]);

  const response = await cancel(first.token, first.booking.bookingId).expect(200);
  expect(cancelResponse.parse(response.body).promoted).toMatchObject({
    bookingId: ids[0], status: 'CONFIRMED',
  });
});

it('skips an expired waitlisted member and preserves that entry', async () => {
  const first = await bookAs(1);
  const second = await bookAs(2);
  const third = await bookAs(3);
  await pool.query('UPDATE membership SET status = $3 WHERE gym_id = $1 AND member_id = $2', [
    second.booking.gymId, second.booking.memberId, 'EXPIRED',
  ]);

  const response = await cancel(first.token, first.booking.bookingId).expect(200);
  expect(cancelResponse.parse(response.body).promoted).toEqual({ ...third.booking, status: 'CONFIRMED' });
  const admin = await loginAs(app, adminEmail);
  const { bookings } = rosterResponse.parse((await roster(admin).expect(200)).body);
  expect(bookings[1]).toMatchObject(second.booking);
});

it('promotes nobody when cancelling a waitlisted booking', async () => {
  const first = await bookAs(1);
  const second = await bookAs(2);
  const third = await bookAs(3);
  const response = await cancel(second.token, second.booking.bookingId).expect(200);
  expect(cancelResponse.parse(response.body)).toEqual({
    booking: { ...second.booking, status: 'CANCELLED' },
    promoted: null,
  });
  const admin = await loginAs(app, adminEmail);
  const { bookings } = rosterResponse.parse((await roster(admin).expect(200)).body);
  expect(bookings).toMatchObject([first.booking, third.booking]);
});

it('promotes nobody when cancelling a confirmed booking in a closed class', async () => {
  const first = await bookAs(1);
  const second = await bookAs(2);
  const admin = await loginAs(app, adminEmail);
  await request(app).patch(`/classes/${classId}`).set('Authorization', `Bearer ${admin}`)
    .send({ status: 'CLOSED' }).expect(200);

  const response = await cancel(first.token, first.booking.bookingId).expect(200);
  expect(cancelResponse.parse(response.body).promoted).toBeNull();
  const { bookings } = rosterResponse.parse((await roster(admin).expect(200)).body);
  expect(bookings).toMatchObject([second.booking]);
});

it('allows only the booking owner or an admin of the same gym to cancel', async () => {
  const first = await bookAs(1);
  const otherMember = await loginAs(app, memberEmail(2));
  const otherAdmin = await loginAs(app, 'admin.b@gymbridge.test');
  for (const token of [otherMember, otherAdmin]) {
    const response = await cancel(token, first.booking.bookingId).expect(404);
    expect(response.body).toMatchObject({ error: { code: 'NOT_FOUND' } });
  }

  const admin = await loginAs(app, adminEmail);
  const cancelled = await cancel(admin, first.booking.bookingId).expect(200);
  expect(cancelResponse.parse(cancelled.body)).toEqual({
    booking: { ...first.booking, status: 'CANCELLED' },
    promoted: null,
  });
  const repeat = await cancel(admin, first.booking.bookingId).expect(409);
  expect(repeat.body).toMatchObject({ error: { code: 'CONFLICT' } });
  const rebook = await book(first.token).expect(201);
  expect(bookingResponse.parse(rebook.body).booking.status).toBe('CONFIRMED');
});

it('returns not found when a member books another gym’s class', async () => {
  const token = await loginAs(app, 'member1.b@gymbridge.test');
  const response = await book(token).expect(404);
  expect(response.body).toMatchObject({ error: { code: 'NOT_FOUND' } });
});

it('shows the roster only to the gym admin and the class trainer', async () => {
  const first = await bookAs(1);
  const second = await bookAs(2);
  const admin = await loginAs(app, adminEmail);
  const trainer = await loginAs(app, trainerEmail);

  const adminRoster = rosterResponse.parse((await roster(admin).expect(200)).body);
  expect(rosterResponse.parse((await roster(trainer).expect(200)).body)).toEqual(adminRoster);
  expect(adminRoster.bookings).toEqual([
    { ...first.booking, memberName: 'Member 1 A' },
    { ...second.booking, memberName: 'Member 2 A' },
  ]);

  const otherTrainerEmail = 'other.trainer@gymbridge.test';
  await request(app).post('/users').set('Authorization', `Bearer ${admin}`)
    .send({ name: 'Other Trainer', email: otherTrainerEmail, password: 'Passw0rd!', role: 'TRAINER' })
    .expect(201);
  const otherTrainer = await loginAs(app, otherTrainerEmail);
  await roster(otherTrainer).expect(404);
  await roster(first.token).expect(403);
});
