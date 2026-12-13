import { compare, getRounds } from 'bcryptjs';
import request, { type Response } from 'supertest';
import { afterAll, beforeEach, expect, it } from 'vitest';
import { z } from 'zod';
import { app } from '../../app';
import { pool } from '../../config/db';
import { loginAs, resetDb } from '../../test/helpers';
import type { ErrorCode } from '../../types';

const adminEmail = 'admin.a@gymbridge.test';
const trainerEmail = 'trainer.a@gymbridge.test';
const memberEmail = 'member1.a@gymbridge.test';
const password = 'Passw0rd!';
const newUser = { name: 'New Member', email: 'new@gymbridge.test', password, role: 'MEMBER' };

const userSchema = z.strictObject({
  userId: z.uuid(),
  gymId: z.uuid(),
  name: z.string(),
  email: z.email(),
  role: z.enum(['GYM_ADMIN', 'TRAINER', 'MEMBER']),
  assignedTrainerId: z.uuid().nullable(),
});
const userResponse = z.strictObject({ user: userSchema });
const listResponse = z.strictObject({ users: z.array(userSchema) });

beforeEach(resetDb);

afterAll(async () => {
  await pool.end();
});

async function fixture(email: string) {
  const { rows } = await pool.query<{ userId: string; gymId: string }>(
    'SELECT user_id AS "userId", gym_id AS "gymId" FROM app_user WHERE email = $1',
    [email],
  );
  const user = rows[0];
  if (!user) throw new Error(`Missing seed user ${email}`);
  return user;
}

function expectNoPasswordHash(response: Response): void {
  expect(/"(?:password|passwordHash|password_hash)"\s*:/.test(response.text)).toBe(false);
}

function expectError(response: Response, code: ErrorCode): void {
  expectNoPasswordHash(response);
  expect(response.body).toEqual({ error: { code, message: expect.any(String) } });
}

it('lists only the admin’s gym users and supports filtering by role', async () => {
  const admin = await fixture(adminEmail);
  const token = await loginAs(app, adminEmail);
  const response = await request(app)
    .get('/users').set('Authorization', `Bearer ${token}`).expect(200);
  expectNoPasswordHash(response);

  const { users } = listResponse.parse(response.body);
  expect(users).toHaveLength(8);
  expect(new Set(users.map((user) => user.gymId))).toEqual(new Set([admin.gymId]));

  const filtered = await request(app)
    .get('/users').query({ role: 'TRAINER' }).set('Authorization', `Bearer ${token}`).expect(200);
  expectNoPasswordHash(filtered);
  expect(listResponse.parse(filtered.body).users).toMatchObject([
    { email: trainerEmail, role: 'TRAINER', gymId: admin.gymId },
  ]);
});

it('creates a gym user with a bcrypt cost-10 hash and allows them to log in', async () => {
  const admin = await fixture(adminEmail);
  const token = await loginAs(app, adminEmail);
  const response = await request(app)
    .post('/users').set('Authorization', `Bearer ${token}`).send(newUser).expect(201);
  expectNoPasswordHash(response);
  const { user } = userResponse.parse(response.body);
  expect(user).toMatchObject({
    gymId: admin.gymId,
    name: newUser.name,
    email: newUser.email,
    role: 'MEMBER',
    assignedTrainerId: null,
  });

  const { rows } = await pool.query<{ password_hash: string }>(
    'SELECT password_hash FROM app_user WHERE gym_id = $1 AND user_id = $2',
    [admin.gymId, user.userId],
  );
  expect(rows.length).toBe(1);
  const storedHash = rows[0].password_hash;
  expect(getRounds(storedHash)).toBe(10);
  expect(await compare(password, storedHash)).toBe(true);

  const login = await request(app)
    .post('/auth/login').send({ email: newUser.email, password }).expect(200);
  expectNoPasswordHash(login);
  expect(login.body).toEqual({ token: expect.any(String), user });
});

it('returns conflict for a duplicate email', async () => {
  const token = await loginAs(app, adminEmail);
  const response = await request(app)
    .post('/users').set('Authorization', `Bearer ${token}`)
    .send({ ...newUser, email: 'member1.b@gymbridge.test' }).expect(409);
  expectError(response, 'CONFLICT');
});

it.each([
  ['member1.b@gymbridge.test', trainerEmail],
  [memberEmail, 'trainer.b@gymbridge.test'],
  [adminEmail, trainerEmail],
  [memberEmail, adminEmail],
])('rejects assigning %s to %s when the gym or role is wrong', async (member, trainer) => {
  const token = await loginAs(app, adminEmail);
  const [{ userId: memberId }, { userId: trainerId }] = await Promise.all([
    fixture(member),
    fixture(trainer),
  ]);
  const response = await request(app)
    .patch(`/users/${memberId}/trainer`).set('Authorization', `Bearer ${token}`)
    .send({ trainerId }).expect(404);
  expectError(response, 'NOT_FOUND');
});

it('forbids members from creating users', async () => {
  const token = await loginAs(app, memberEmail);
  const response = await request(app)
    .post('/users').set('Authorization', `Bearer ${token}`).send(newUser).expect(403);
  expectError(response, 'FORBIDDEN');
});

it('unassigns with null and lists only the caller’s assigned members', async () => {
  const adminToken = await loginAs(app, adminEmail);
  const trainerToken = await loginAs(app, trainerEmail);
  const trainer = await fixture(trainerEmail);
  const member = await fixture(memberEmail);

  const unassigned = await request(app)
    .patch(`/users/${member.userId}/trainer`).set('Authorization', `Bearer ${adminToken}`)
    .send({ trainerId: null }).expect(200);
  expectNoPasswordHash(unassigned);
  expect(userResponse.parse(unassigned.body).user).toMatchObject({
    userId: member.userId,
    assignedTrainerId: null,
  });

  const members = await request(app)
    .get('/trainer/members').set('Authorization', `Bearer ${trainerToken}`).expect(200);
  expectNoPasswordHash(members);
  const { users } = listResponse.parse(members.body);
  expect(users.map((user) => user.email).sort()).toEqual(
    [2, 3, 4, 5, 6].map((number) => `member${number}.a@gymbridge.test`),
  );
  expect(users.every((user) => user.assignedTrainerId === trainer.userId)).toBe(true);

  const reassigned = await request(app)
    .patch(`/users/${member.userId}/trainer`).set('Authorization', `Bearer ${adminToken}`)
    .send({ trainerId: trainer.userId }).expect(200);
  expectNoPasswordHash(reassigned);
  expect(userResponse.parse(reassigned.body).user).toMatchObject({
    userId: member.userId,
    assignedTrainerId: trainer.userId,
  });
});
