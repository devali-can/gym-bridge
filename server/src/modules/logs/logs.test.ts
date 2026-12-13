import request from 'supertest';
import { afterAll, beforeEach, expect, it } from 'vitest';
import { z } from 'zod';
import { app } from '../../app';
import { pool } from '../../config/db';
import { loginAs, resetDb } from '../../test/helpers';

const memberEmail = 'member1.a@gymbridge.test';
const trainerEmail = 'trainer.a@gymbridge.test';
const workout = { setNumber: 1, repetitions: 8, load: 22.5 };

const logSchema = z.strictObject({
  logId: z.uuid(),
  gymId: z.uuid(),
  memberId: z.uuid(),
  exerciseId: z.uuid(),
  recordedAt: z.iso.datetime(),
  setNumber: z.int32(),
  repetitions: z.int32(),
  load: z.number(),
});
const logResponse = z.strictObject({ log: logSchema });
const logList = z.strictObject({ logs: z.array(logSchema) });

beforeEach(resetDb);

afterAll(async () => {
  await pool.end();
});

async function memberFixture() {
  const { rows } = await pool.query<{ memberId: string; gymId: string }>(
    'SELECT user_id AS "memberId", gym_id AS "gymId" FROM app_user WHERE email = $1',
    [memberEmail],
  );
  return rows[0];
}

async function fixtureExercise(name: string) {
  const { rows } = await pool.query<{ exerciseId: string }>(
    'SELECT exercise_id AS "exerciseId" FROM exercise WHERE name = $1 AND gym_id IS NULL',
    [name],
  );
  return rows[0].exerciseId;
}

function listLogs(token: string, memberId: string) {
  return request(app).get(`/members/${memberId}/logs`).set('Authorization', `Bearer ${token}`);
}

it('lets members log and read their own workouts and assigned trainers read them', async () => {
  const { memberId, gymId } = await memberFixture();
  const exerciseId = await fixtureExercise('Squat');
  const member = await loginAs(app, memberEmail);
  const trainer = await loginAs(app, trainerEmail);
  const created = await request(app).post('/logs').set('Authorization', `Bearer ${member}`)
    .send({ exerciseId, ...workout }).expect(201);
  const { log } = logResponse.parse(created.body);
  expect(log).toMatchObject({ ...workout, exerciseId, memberId, gymId });
  expect(Math.abs(Date.now() - Date.parse(log.recordedAt))).toBeLessThan(10_000);

  for (const token of [member, trainer]) {
    expect(logList.parse((await listLogs(token, memberId).expect(200)).body).logs).toEqual([log]);
  }
  for (const email of ['member2.a@gymbridge.test', 'admin.b@gymbridge.test']) {
    const response = await listLogs(await loginAs(app, email), memberId).expect(404);
    expect(response.body).toMatchObject({ error: { code: 'NOT_FOUND' } });
  }
  const admin = await loginAs(app, 'admin.a@gymbridge.test');
  await request(app).patch(`/users/${memberId}/trainer`).set('Authorization', `Bearer ${admin}`)
    .send({ trainerId: null }).expect(200);
  const unassigned = await listLogs(trainer, memberId).expect(404);
  expect(unassigned.body).toMatchObject({ error: { code: 'NOT_FOUND' } });
});

it('keeps logs across plan revisions and returns the requested date range newest first', async () => {
  const { memberId } = await memberFixture();
  const trainer = await loginAs(app, trainerEmail);
  const member = await loginAs(app, memberEmail);
  const squat = await fixtureExercise('Squat');
  const deadlift = await fixtureExercise('Deadlift');
  const plansPath = `/members/${memberId}/plans`;
  await request(app).post(plansPath).set('Authorization', `Bearer ${trainer}`).send({
    startDate: '2026-06-01', exercises: [{ exerciseId: squat, position: 1, targetSets: 3, targetReps: 8 }],
  }).expect(201);

  const first = await request(app).post('/logs').set('Authorization', `Bearer ${member}`)
    .send({ ...workout, exerciseId: squat, recordedAt: '2026-06-01T20:00:00.000Z' }).expect(201);
  const older = logResponse.parse(first.body).log;

  await request(app).post(plansPath).set('Authorization', `Bearer ${trainer}`).send({
    startDate: '2026-06-02', exercises: [{ exerciseId: deadlift, position: 1, targetSets: 3, targetReps: 6 }],
  }).expect(201);
  const second = await request(app).post('/logs').set('Authorization', `Bearer ${member}`)
    .send({ ...workout, exerciseId: squat, recordedAt: '2026-06-02T20:00:00Z' }).expect(201);
  const newer = logResponse.parse(second.body).log;

  expect(logList.parse((await listLogs(trainer, memberId).expect(200)).body).logs).toEqual([newer, older]);
  const byDate = await listLogs(trainer, memberId).query({ from: '2026-06-01', to: '2026-06-01' }).expect(200);
  expect(logList.parse(byDate.body).logs).toEqual([older]);
  const byTime = await listLogs(member, memberId).query({
    from: '2026-06-02T20:00:00Z', to: '2026-06-02T20:00:00Z',
  }).expect(200);
  expect(logList.parse(byTime.body).logs).toEqual([newer]);
});

it('rejects an exercise owned by another gym', async () => {
  const foreignTrainer = await loginAs(app, 'trainer.b@gymbridge.test');
  const foreign = await request(app).post('/exercises').set('Authorization', `Bearer ${foreignTrainer}`)
    .send({ name: 'Foreign exercise' }).expect(201);
  const exerciseId = z.object({ exercise: z.object({ exerciseId: z.uuid() }) }).parse(foreign.body).exercise.exerciseId;
  const member = await loginAs(app, memberEmail);

  const response = await request(app).post('/logs').set('Authorization', `Bearer ${member}`)
    .send({ ...workout, exerciseId }).expect(404);
  expect(response.body).toMatchObject({ error: { code: 'NOT_FOUND' } });
  const { memberId } = await memberFixture();
  expect(logList.parse((await listLogs(member, memberId).expect(200)).body).logs).toEqual([]);
});
