import request from 'supertest';
import { afterAll, beforeEach, expect, it } from 'vitest';
import { z } from 'zod';
import { app } from '../../app';
import { pool } from '../../config/db';
import { loginAs, resetDb } from '../../test/helpers';
import type { PlanExercise } from '../../types';

const memberEmail = 'member1.a@gymbridge.test';
const trainerEmail = 'trainer.a@gymbridge.test';
const startDate = '2026-06-01';

const planSchema = z.strictObject({
  planId: z.uuid(),
  gymId: z.uuid(),
  memberId: z.uuid(),
  trainerId: z.uuid(),
  version: z.int32(),
  startDate: z.iso.date(),
  isCurrent: z.boolean(),
  exercises: z.array(z.strictObject({
    exerciseId: z.uuid(),
    exerciseName: z.string(),
    position: z.int32(),
    targetSets: z.int32(),
    targetReps: z.int32(),
  })),
});
const planResponse = z.strictObject({ plan: planSchema });
const planList = z.strictObject({ plans: z.array(planSchema) });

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

async function fixtureExercise(name: string) {
  const { rows } = await pool.query<{ exerciseId: string }>(
    'SELECT exercise_id AS "exerciseId" FROM exercise WHERE name = $1 AND gym_id IS NULL',
    [name],
  );
  return rows[0].exerciseId;
}

function createPlan(token: string, memberId: string, exercises: Omit<PlanExercise, 'exerciseName'>[]) {
  return request(app).post(`/members/${memberId}/plans`).set('Authorization', `Bearer ${token}`)
    .send({ startDate, exercises });
}

function listPlans(token: string, memberId: string) {
  return request(app).get(`/members/${memberId}/plans`).set('Authorization', `Bearer ${token}`);
}

it('creates consecutive versions and returns the full exercise history newest first', async () => {
  const member = await fixtureUser(memberEmail);
  const trainer = await fixtureUser(trainerEmail);
  const token = await loginAs(app, trainerEmail);
  const squat = { exerciseId: await fixtureExercise('Squat'), position: 1, targetSets: 3, targetReps: 8 };
  const local = await request(app).post('/exercises').set('Authorization', `Bearer ${token}`)
    .send({ name: 'Step-up' }).expect(201);
  const exerciseId = z.object({ exercise: z.object({ exerciseId: z.uuid() }) }).parse(local.body).exercise.exerciseId;
  const stepUp = { exerciseId, position: 2, targetSets: 2, targetReps: 10 };

  const first = planResponse.parse((await createPlan(token, member.userId, [squat]).expect(201)).body).plan;
  expect(first).toMatchObject({ version: 1, isCurrent: true, memberId: member.userId, gymId: member.gymId,
    trainerId: trainer.userId, startDate, exercises: [{ ...squat, exerciseName: 'Squat' }] });
  const second = planResponse.parse((await createPlan(token, member.userId, [stepUp, squat]).expect(201)).body).plan;
  expect(second).toMatchObject({ version: 2, isCurrent: true, exercises: [
    { ...squat, exerciseName: 'Squat' },
    { ...stepUp, exerciseName: 'Step-up' },
  ] });

  const own = await loginAs(app, memberEmail);
  expect(planList.parse((await listPlans(own, member.userId.toUpperCase()).expect(200)).body).plans)
    .toEqual([second, { ...first, isCurrent: false }]);
});

it('serializes two revisions of the same member without reusing a version', async () => {
  const member = await fixtureUser(memberEmail);
  const trainer = await loginAs(app, trainerEmail);
  const item = { exerciseId: await fixtureExercise('Squat'), position: 1, targetSets: 3, targetReps: 8 };
  const responses = await Promise.all([
    createPlan(trainer, member.userId, [item]).expect(201),
    createPlan(trainer, member.userId, [item]).expect(201),
  ]);
  expect(responses.map((response) => planResponse.parse(response.body).plan.version).sort()).toEqual([1, 2]);
  const { plans } = planList.parse((await listPlans(trainer, member.userId).expect(200)).body);
  expect(plans.map(({ version, isCurrent }) => ({ version, isCurrent }))).toEqual([
    { version: 2, isCurrent: true },
    { version: 1, isCurrent: false },
  ]);
});

it('returns not found for an unassigned trainer, another member, and a foreign admin', async () => {
  const member = await fixtureUser(memberEmail);
  const admin = await loginAs(app, 'admin.a@gymbridge.test');
  const otherTrainerEmail = 'other.trainer@gymbridge.test';
  await request(app).post('/users').set('Authorization', `Bearer ${admin}`).send({
    email: otherTrainerEmail, name: 'Other Trainer', password: 'Passw0rd!', role: 'TRAINER',
  }).expect(201);
  const otherTrainer = await loginAs(app, otherTrainerEmail);
  const trainer = await loginAs(app, trainerEmail);
  const exercise = { exerciseId: await fixtureExercise('Squat'), position: 1, targetSets: 3, targetReps: 8 };
  await createPlan(trainer, member.userId, [exercise]).expect(201);

  const blocked = await createPlan(otherTrainer, member.userId, [exercise]).expect(404);
  expect(blocked.body).toMatchObject({ error: { code: 'NOT_FOUND' } });
  for (const token of [otherTrainer, await loginAs(app, 'member2.a@gymbridge.test'),
    await loginAs(app, 'admin.b@gymbridge.test')]) {
    const response = await listPlans(token, member.userId).expect(404);
    expect(response.body).toMatchObject({ error: { code: 'NOT_FOUND' } });
  }
  expect(planList.parse((await listPlans(admin, member.userId).expect(200)).body).plans).toHaveLength(1);
});

it('rejects a foreign exercise and leaves the previous plan current', async () => {
  const member = await fixtureUser(memberEmail);
  const trainer = await loginAs(app, trainerEmail);
  const foreignTrainer = await loginAs(app, 'trainer.b@gymbridge.test');
  const foreign = await request(app).post('/exercises').set('Authorization', `Bearer ${foreignTrainer}`)
    .send({ name: 'Foreign exercise' }).expect(201);
  const exerciseId = z.object({ exercise: z.object({ exerciseId: z.uuid() }) }).parse(foreign.body).exercise.exerciseId;
  const squat = { exerciseId: await fixtureExercise('Squat'), position: 1, targetSets: 3, targetReps: 8 };
  const first = planResponse.parse((await createPlan(trainer, member.userId, [squat]).expect(201)).body).plan;

  const response = await createPlan(trainer, member.userId, [squat, { ...squat, exerciseId, position: 2 }]).expect(404);
  expect(response.body).toMatchObject({ error: { code: 'NOT_FOUND' } });
  expect(planList.parse((await listPlans(trainer, member.userId).expect(200)).body).plans).toEqual([first]);
});

it('returns validation for an empty exercise list and duplicate positions', async () => {
  const member = await fixtureUser(memberEmail);
  const trainer = await loginAs(app, trainerEmail);
  const squat = { exerciseId: await fixtureExercise('Squat'), position: 1, targetSets: 3, targetReps: 8 };
  const deadlift = { ...squat, exerciseId: await fixtureExercise('Deadlift') };
  for (const exercises of [[], [squat, deadlift]]) {
    const response = await createPlan(trainer, member.userId, exercises).expect(400);
    expect(response.body).toMatchObject({ error: { code: 'VALIDATION' } });
  }
  expect(planList.parse((await listPlans(trainer, member.userId).expect(200)).body).plans).toEqual([]);
});
