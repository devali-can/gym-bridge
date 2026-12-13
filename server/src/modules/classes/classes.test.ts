import request from 'supertest';
import { afterAll, beforeEach, expect, it } from 'vitest';
import { z } from 'zod';
import { app } from '../../app';
import { pool } from '../../config/db';
import { loginAs, resetDb } from '../../test/helpers';

const adminEmail = 'admin.a@gymbridge.test';
const trainerEmail = 'trainer.a@gymbridge.test';
const newClass = { name: 'Mobility', startTime: '2027-06-10T12:00:00.000Z', capacity: 5 };

const groupClassSchema = z.strictObject({
  classId: z.uuid(),
  gymId: z.uuid(),
  trainerId: z.uuid(),
  name: z.string(),
  startTime: z.iso.datetime(),
  capacity: z.number().int(),
  status: z.enum(['OPEN', 'CLOSED']),
});
const classResponse = z.strictObject({ class: groupClassSchema });
const listResponse = z.strictObject({
  classes: z.array(groupClassSchema.extend({
    confirmedCount: z.number().int(),
    waitlistCount: z.number().int(),
  })),
});

beforeEach(resetDb);

afterAll(async () => {
  await pool.end();
});

async function fixtureUser(email: string) {
  const { rows } = await pool.query<{ userId: string; gymId: string }>(
    'SELECT user_id AS "userId", gym_id AS "gymId" FROM app_user WHERE email = $1',
    [email],
  );
  return rows[0];
}

it('lists the caller gym’s classes in start order with confirmed and waitlisted counts', async () => {
  const memberEmail = 'member1.a@gymbridge.test';
  const { gymId } = await fixtureUser(memberEmail);
  const first = await loginAs(app, memberEmail);
  const second = await loginAs(app, 'member2.a@gymbridge.test');
  const initial = await request(app).get('/classes').set('Authorization', `Bearer ${first}`).expect(200);
  const { classes } = listResponse.parse(initial.body);
  expect(classes.map(({ name }) => name)).toEqual(['Spin Capacity-1', 'Yoga', 'HIIT']);
  expect(classes.every((entry) => entry.gymId === gymId)).toBe(true);
  const path = `/classes/${classes[0].classId}/book`;
  await request(app).post(path).set('Authorization', `Bearer ${first}`).expect(201);
  await request(app).post(path).set('Authorization', `Bearer ${second}`).expect(201);

  const counted = await request(app).get('/classes').set('Authorization', `Bearer ${first}`).expect(200);
  expect(listResponse.parse(counted.body).classes.map(({ confirmedCount, waitlistCount }) =>
    [confirmedCount, waitlistCount],
  )).toEqual([[1, 1], [0, 0], [0, 0]]);
});

it('creates a class for a trainer in the gym and supports a partial patch', async () => {
  const trainer = await fixtureUser(trainerEmail);
  const admin = await loginAs(app, adminEmail);
  const created = await request(app).post('/classes').set('Authorization', `Bearer ${admin}`)
    .send({ ...newClass, trainerId: trainer.userId }).expect(201);
  const groupClass = classResponse.parse(created.body).class;
  expect(groupClass).toMatchObject({
    ...newClass, gymId: trainer.gymId, trainerId: trainer.userId, status: 'OPEN',
  });

  const updated = await request(app).patch(`/classes/${groupClass.classId}`)
    .set('Authorization', `Bearer ${admin}`).send({ name: 'Advanced Mobility', capacity: 2 }).expect(200);
  expect(classResponse.parse(updated.body).class).toEqual({ ...groupClass, name: 'Advanced Mobility', capacity: 2 });
});

it.each(['trainer.b@gymbridge.test', 'member1.a@gymbridge.test'])(
  'rejects %s as the trainer of a class in gym A',
  async (email) => {
    const { userId } = await fixtureUser(email);
    const admin = await loginAs(app, adminEmail);
    const response = await request(app).post('/classes').set('Authorization', `Bearer ${admin}`)
      .send({ ...newClass, trainerId: userId }).expect(404);
    expect(response.body).toMatchObject({ error: { code: 'NOT_FOUND' } });
  },
);

it('rejects capacity below the confirmed count', async () => {
  const admin = await loginAs(app, adminEmail);
  const list = await request(app).get('/classes').set('Authorization', `Bearer ${admin}`).expect(200);
  const groupClass = listResponse.parse(list.body).classes.find(({ name }) => name === 'HIIT');
  if (!groupClass) throw new Error('Missing seed HIIT class');

  for (const person of ['member1.a@gymbridge.test', 'member2.a@gymbridge.test']) {
    const token = await loginAs(app, person);
    await request(app).post(`/classes/${groupClass.classId}/book`).set('Authorization', `Bearer ${token}`).expect(201);
  }
  const response = await request(app).patch(`/classes/${groupClass.classId}`)
    .set('Authorization', `Bearer ${admin}`).send({ capacity: 1 }).expect(409);
  expect(response.body).toMatchObject({ error: { code: 'CONFLICT' } });
});
