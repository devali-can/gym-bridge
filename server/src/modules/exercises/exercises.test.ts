import request from 'supertest';
import { afterAll, beforeEach, expect, it } from 'vitest';
import { z } from 'zod';
import { app } from '../../app';
import { pool } from '../../config/db';
import { loginAs, resetDb } from '../../test/helpers';

const exerciseSchema = z.strictObject({
  exerciseId: z.uuid(),
  gymId: z.uuid().nullable(),
  name: z.string(),
});
const exerciseResponse = z.strictObject({ exercise: exerciseSchema });
const catalog = z.strictObject({ exercises: z.array(exerciseSchema) });

beforeEach(resetDb);

afterAll(async () => {
  await pool.end();
});

it('lets admins and trainers create gym exercises and lists only global and own exercises', async () => {
  const admin = await loginAs(app, 'admin.a@gymbridge.test');
  const trainer = await loginAs(app, 'trainer.b@gymbridge.test');
  const member = await loginAs(app, 'member1.a@gymbridge.test');
  const local = await request(app).post('/exercises').set('Authorization', `Bearer ${admin}`)
    .send({ name: 'Step-up' }).expect(201);
  const foreign = await request(app).post('/exercises').set('Authorization', `Bearer ${trainer}`)
    .send({ name: 'Lunge' }).expect(201);
  const localExercise = exerciseResponse.parse(local.body).exercise;
  const foreignExercise = exerciseResponse.parse(foreign.body).exercise;
  expect(localExercise.gymId).toEqual(expect.any(String));
  expect(foreignExercise.gymId).toEqual(expect.any(String));
  expect(foreignExercise.gymId).not.toBe(localExercise.gymId);

  const response = await request(app).get('/exercises').set('Authorization', `Bearer ${member}`).expect(200);
  const { exercises } = catalog.parse(response.body);
  expect(exercises.filter(({ gymId }) => gymId !== null)).toEqual([localExercise]);
  expect(exercises.filter(({ gymId }) => gymId === null).map(({ name }) => name).sort())
    .toEqual(['Bench Press', 'Deadlift', 'Pull-up', 'Squat']);
});

it('forbids members from creating exercises', async () => {
  const member = await loginAs(app, 'member1.a@gymbridge.test');
  const response = await request(app).post('/exercises').set('Authorization', `Bearer ${member}`)
    .send({ name: 'Step-up' }).expect(403);
  expect(response.body).toMatchObject({ error: { code: 'FORBIDDEN' } });
});
