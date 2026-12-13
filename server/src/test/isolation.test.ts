import request, { type Response } from 'supertest';
import { afterAll, beforeEach, expect, it } from 'vitest';
import { z } from 'zod';
import { app } from '../app';
import { pool } from '../config/db';
import { resetDb } from './helpers';

const password = 'Passw0rd!';
const actors = {
  admin: 'admin.a@gymbridge.test',
  trainer: 'trainer.a@gymbridge.test',
  member: 'member1.a@gymbridge.test',
};

interface GymFixture {
  gymId: string;
  memberId: string;
  trainerId: string;
  membershipId: string;
  classId: string;
  yogaId: string;
  bookingId: string;
  exerciseId: string;
  planId: string;
  logId: string;
}

interface Fixtures {
  a: GymFixture;
  b: GymFixture;
}

interface EndpointCase {
  name: string;
  actor: keyof typeof actors;
  method: 'get' | 'post' | 'patch' | 'delete';
  path: (fixtures: Fixtures) => string;
  body?: (fixtures: Fixtures) => object;
}

interface DeniedCase extends EndpointCase {
  status: 404 | 403;
}

interface AllowedCase extends EndpointCase {
  status: 200 | 201;
  expectedId: (gym: GymFixture) => string;
}

let fixtures: Fixtures;

async function loadFixture(suffix: 'a' | 'b'): Promise<GymFixture> {
  const { rows: [seed] } = await pool.query<Omit<GymFixture, 'bookingId' | 'exerciseId' | 'planId' | 'logId'>>(
    `SELECT member.gym_id AS "gymId", member.user_id AS "memberId",
       member.assigned_trainer_id AS "trainerId", membership.membership_id AS "membershipId",
       spin.class_id AS "classId", yoga.class_id AS "yogaId"
     FROM app_user AS member
     JOIN membership ON membership.gym_id = member.gym_id AND membership.member_id = member.user_id
     JOIN group_class AS spin ON spin.gym_id = member.gym_id AND spin.name = $2
     JOIN group_class AS yoga ON yoga.gym_id = member.gym_id AND yoga.name = $3
     WHERE member.email = $1`,
    [`member1.${suffix}@gymbridge.test`, 'Spin Capacity-1', 'Yoga'],
  );
  if (!seed) throw new Error(`Missing isolation seed for gym ${suffix}.`);

  const { rows: [{ exerciseId }] } = await pool.query<{ exerciseId: string }>(
    'INSERT INTO exercise (gym_id, name) VALUES ($1, $2) RETURNING exercise_id AS "exerciseId"',
    [seed.gymId, `Isolation exercise ${suffix}`],
  );
  const { rows: [{ planId }] } = await pool.query<{ planId: string }>(
    `INSERT INTO training_plan (gym_id, member_id, trainer_id, version, start_date)
     VALUES ($1, $2, $3, $4, CURRENT_DATE) RETURNING plan_id AS "planId"`,
    [seed.gymId, seed.memberId, seed.trainerId, 1],
  );
  await pool.query(
    'INSERT INTO plan_exercise (plan_id, exercise_id, position, target_sets, target_reps) VALUES ($1, $2, $3, $4, $5)',
    [planId, exerciseId, 1, 3, 8],
  );
  const { rows: [{ bookingId }] } = await pool.query<{ bookingId: string }>(
    `INSERT INTO booking (gym_id, class_id, member_id, status)
     VALUES ($1, $2, $3, $4) RETURNING booking_id AS "bookingId"`,
    [seed.gymId, seed.classId, seed.memberId, 'CONFIRMED'],
  );
  const { rows: [{ logId }] } = await pool.query<{ logId: string }>(
    `INSERT INTO workout_log (gym_id, member_id, exercise_id, set_number, repetitions, load)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING log_id AS "logId"`,
    [seed.gymId, seed.memberId, exerciseId, 1, 8, 25],
  );
  return { ...seed, bookingId, exerciseId, planId, logId };
}

beforeEach(async () => {
  await resetDb();
  fixtures = { a: await loadFixture('a'), b: await loadFixture('b') };
});

afterAll(async () => {
  await pool.end();
});

function expectNoLeaks(response: Response): void {
  for (const [key, id] of Object.entries(fixtures.b)) {
    expect(response.text.includes(id), `Gym B ${key} leaked`).toBe(false);
  }
  expect(/"(?:password|passwordHash|password_hash)"\s*:/i.test(response.text), 'Credential field leaked').toBe(false);
  expect(response.text.includes(password), 'Plaintext password leaked').toBe(false);
  expect(/\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}/.test(response.text), 'Bcrypt hash leaked').toBe(false);
}

async function call(endpoint: EndpointCase): Promise<Response> {
  const client = request(app);
  const login = await client.post('/auth/login').send({ email: actors[endpoint.actor], password });
  expectNoLeaks(login);
  expect(login.status).toBe(200);
  const { token } = z.object({ token: z.string().min(1) }).parse(login.body);
  const outgoing = client[endpoint.method](endpoint.path(fixtures)).set('Authorization', `Bearer ${token}`);
  return endpoint.body ? outgoing.send(endpoint.body(fixtures)) : outgoing;
}

const membershipBody = (memberId: string) => ({
  memberId, package: 'Quarterly', startDate: '2026-01-01', endDate: '2026-03-31',
});
const classBody = (trainerId: string) => ({
  trainerId, name: 'Isolation class', startTime: '2027-06-10T12:00:00Z', capacity: 2,
});
const planBody = (exerciseId: string) => ({
  startDate: '2026-01-01', exercises: [{ exerciseId, position: 1, targetSets: 3, targetReps: 8 }],
});
const logBody = (exerciseId: string) => ({ exerciseId, setNumber: 1, repetitions: 8, load: 25 });
const paymentBody = () => ({ amount: 20, method: 'cash' });

const denied: DeniedCase[] = [
  {
    name: 'PATCH /users/:id/trainer with a Gym B member', actor: 'admin', method: 'patch', status: 404,
    path: ({ b }) => `/users/${b.memberId}/trainer`, body: ({ a }) => ({ trainerId: a.trainerId }),
  },
  {
    name: 'PATCH /users/:id/trainer with a Gym B trainer', actor: 'admin', method: 'patch', status: 404,
    path: ({ a }) => `/users/${a.memberId}/trainer`, body: ({ b }) => ({ trainerId: b.trainerId }),
  },
  {
    name: 'POST /memberships for a Gym B member', actor: 'admin', method: 'post', status: 404,
    path: () => '/memberships', body: ({ b }) => membershipBody(b.memberId),
  },
  {
    name: 'PATCH /memberships/:id in Gym B', actor: 'admin', method: 'patch', status: 404,
    path: ({ b }) => `/memberships/${b.membershipId}`, body: () => ({ status: 'SUSPENDED' }),
  },
  {
    name: 'GET /memberships/:id/payments in Gym B', actor: 'admin', method: 'get', status: 404,
    path: ({ b }) => `/memberships/${b.membershipId}/payments`,
  },
  {
    name: 'POST /memberships/:id/payments in Gym B', actor: 'admin', method: 'post', status: 404,
    path: ({ b }) => `/memberships/${b.membershipId}/payments`, body: paymentBody,
  },
  {
    name: 'POST /classes with a Gym B trainer', actor: 'admin', method: 'post', status: 404,
    path: () => '/classes', body: ({ b }) => classBody(b.trainerId),
  },
  {
    name: 'PATCH /classes/:id in Gym B', actor: 'admin', method: 'patch', status: 404,
    path: ({ b }) => `/classes/${b.classId}`, body: () => ({ capacity: 3 }),
  },
  {
    name: 'POST /classes/:id/book in Gym B', actor: 'member', method: 'post', status: 404,
    path: ({ b }) => `/classes/${b.classId}/book`,
  },
  {
    name: 'DELETE /bookings/:id in Gym B as admin', actor: 'admin', method: 'delete', status: 404,
    path: ({ b }) => `/bookings/${b.bookingId}`,
  },
  {
    name: 'DELETE /bookings/:id in Gym B as member', actor: 'member', method: 'delete', status: 404,
    path: ({ b }) => `/bookings/${b.bookingId}`,
  },
  {
    name: 'GET /classes/:id/roster in Gym B as admin', actor: 'admin', method: 'get', status: 404,
    path: ({ b }) => `/classes/${b.classId}/roster`,
  },
  {
    name: 'GET /classes/:id/roster in Gym B as trainer', actor: 'trainer', method: 'get', status: 404,
    path: ({ b }) => `/classes/${b.classId}/roster`,
  },
  ...(['admin', 'trainer', 'member'] as const).flatMap((actor): DeniedCase[] => [
    {
      name: `GET /members/:memberId/plans in Gym B as ${actor}`, actor, method: 'get', status: 404,
      path: ({ b }) => `/members/${b.memberId}/plans`,
    },
    {
      name: `GET /members/:memberId/logs in Gym B as ${actor}`, actor, method: 'get', status: 404,
      path: ({ b }) => `/members/${b.memberId}/logs`,
    },
  ]),
  {
    name: 'POST /members/:memberId/plans for a Gym B member', actor: 'trainer', method: 'post', status: 404,
    path: ({ b }) => `/members/${b.memberId}/plans`, body: ({ a }) => planBody(a.exerciseId),
  },
  {
    name: 'POST /members/:memberId/plans with a Gym B exercise', actor: 'trainer', method: 'post', status: 404,
    path: ({ a }) => `/members/${a.memberId}/plans`, body: ({ b }) => planBody(b.exerciseId),
  },
  {
    name: 'POST /logs with a Gym B exercise', actor: 'member', method: 'post', status: 404,
    path: () => '/logs', body: ({ b }) => logBody(b.exerciseId),
  },
  {
    name: 'GET /memberships/:id/payments in Gym B as member', actor: 'member', method: 'get', status: 403,
    path: ({ b }) => `/memberships/${b.membershipId}/payments`,
  },
  {
    name: 'GET /classes/:id/roster in Gym B as member', actor: 'member', method: 'get', status: 403,
    path: ({ b }) => `/classes/${b.classId}/roster`,
  },
  {
    name: 'POST /classes/:id/book in Gym B as trainer', actor: 'trainer', method: 'post', status: 403,
    path: ({ b }) => `/classes/${b.classId}/book`,
  },
  {
    name: 'POST /members/:memberId/plans in Gym B as admin', actor: 'admin', method: 'post', status: 403,
    path: ({ b }) => `/members/${b.memberId}/plans`, body: ({ b }) => planBody(b.exerciseId),
  },
  {
    name: 'POST /logs with a Gym B exercise as trainer', actor: 'trainer', method: 'post', status: 403,
    path: () => '/logs', body: ({ b }) => logBody(b.exerciseId),
  },
];

it.each(denied)('$name returns $status without leaking data', async (endpoint) => {
  const response = await call(endpoint);
  expectNoLeaks(response);
  expect(response.status).toBe(endpoint.status);
  expect(response.body).toMatchObject({
    error: { code: endpoint.status === 404 ? 'NOT_FOUND' : 'FORBIDDEN', message: expect.any(String) },
  });
});

// Successful calls cover token-scoped endpoints and check the response DTOs on the ID-scoped routes.
const allowed: AllowedCase[] = [
  {
    name: 'GET /auth/me', actor: 'member', method: 'get', status: 200,
    path: () => '/auth/me', expectedId: (a) => a.memberId,
  },
  {
    name: 'GET /users?role=MEMBER', actor: 'admin', method: 'get', status: 200,
    path: () => '/users?role=MEMBER', expectedId: (a) => a.memberId,
  },
  {
    name: 'POST /users', actor: 'admin', method: 'post', status: 201, path: () => '/users',
    body: () => ({ name: 'Isolation Member', email: 'isolation@gymbridge.test', password, role: 'MEMBER' }),
    expectedId: (a) => a.gymId,
  },
  {
    name: 'PATCH /users/:id/trainer', actor: 'admin', method: 'patch', status: 200,
    path: ({ a }) => `/users/${a.memberId}/trainer`, body: () => ({ trainerId: null }),
    expectedId: (a) => a.memberId,
  },
  {
    name: 'GET /trainer/members', actor: 'trainer', method: 'get', status: 200,
    path: () => '/trainer/members', expectedId: (a) => a.memberId,
  },
  ...(['admin', 'member'] as const).map((actor): AllowedCase => ({
    name: `GET /memberships as ${actor}`, actor, method: 'get', status: 200,
    path: () => '/memberships', expectedId: (a) => a.membershipId,
  })),
  {
    name: 'POST /memberships', actor: 'admin', method: 'post', status: 201,
    path: () => '/memberships', body: ({ a }) => membershipBody(a.memberId), expectedId: (a) => a.memberId,
  },
  {
    name: 'PATCH /memberships/:id', actor: 'admin', method: 'patch', status: 200,
    path: ({ a }) => `/memberships/${a.membershipId}`, body: () => ({ status: 'SUSPENDED' }),
    expectedId: (a) => a.membershipId,
  },
  {
    name: 'GET /memberships/:id/payments', actor: 'admin', method: 'get', status: 200,
    path: ({ a }) => `/memberships/${a.membershipId}/payments`, expectedId: (a) => a.membershipId,
  },
  {
    name: 'POST /memberships/:id/payments', actor: 'admin', method: 'post', status: 201,
    path: ({ a }) => `/memberships/${a.membershipId}/payments`, body: paymentBody,
    expectedId: (a) => a.membershipId,
  },
  {
    name: 'GET /classes', actor: 'member', method: 'get', status: 200,
    path: () => '/classes', expectedId: (a) => a.classId,
  },
  {
    name: 'POST /classes', actor: 'admin', method: 'post', status: 201,
    path: () => '/classes', body: ({ a }) => classBody(a.trainerId), expectedId: (a) => a.trainerId,
  },
  {
    name: 'PATCH /classes/:id', actor: 'admin', method: 'patch', status: 200,
    path: ({ a }) => `/classes/${a.classId}`, body: () => ({ capacity: 2 }), expectedId: (a) => a.classId,
  },
  {
    name: 'POST /classes/:id/book', actor: 'member', method: 'post', status: 201,
    path: ({ a }) => `/classes/${a.yogaId}/book`, expectedId: (a) => a.yogaId,
  },
  {
    name: 'DELETE /bookings/:id', actor: 'member', method: 'delete', status: 200,
    path: ({ a }) => `/bookings/${a.bookingId}`, expectedId: (a) => a.bookingId,
  },
  {
    name: 'GET /bookings/mine', actor: 'member', method: 'get', status: 200,
    path: () => '/bookings/mine', expectedId: (a) => a.bookingId,
  },
  {
    name: 'GET /classes/:id/roster', actor: 'trainer', method: 'get', status: 200,
    path: ({ a }) => `/classes/${a.classId}/roster`, expectedId: (a) => a.bookingId,
  },
  {
    name: 'GET /exercises', actor: 'member', method: 'get', status: 200,
    path: () => '/exercises', expectedId: (a) => a.exerciseId,
  },
  {
    name: 'POST /exercises', actor: 'trainer', method: 'post', status: 201,
    path: () => '/exercises', body: () => ({ name: 'Gym A exercise' }), expectedId: (a) => a.gymId,
  },
  {
    name: 'GET /members/:memberId/plans', actor: 'member', method: 'get', status: 200,
    path: ({ a }) => `/members/${a.memberId}/plans`, expectedId: (a) => a.planId,
  },
  {
    name: 'POST /members/:memberId/plans', actor: 'trainer', method: 'post', status: 201,
    path: ({ a }) => `/members/${a.memberId}/plans`, body: ({ a }) => planBody(a.exerciseId),
    expectedId: (a) => a.exerciseId,
  },
  {
    name: 'POST /logs', actor: 'member', method: 'post', status: 201,
    path: () => '/logs', body: ({ a }) => logBody(a.exerciseId), expectedId: (a) => a.memberId,
  },
  {
    name: 'GET /members/:memberId/logs', actor: 'trainer', method: 'get', status: 200,
    path: ({ a }) => `/members/${a.memberId}/logs`, expectedId: (a) => a.logId,
  },
];

it.each(allowed)('$name returns Gym A data without leaking Gym B data or credentials', async (endpoint) => {
  const response = await call(endpoint);
  expectNoLeaks(response);
  expect(response.status).toBe(endpoint.status);
  expect(response.text.includes(endpoint.expectedId(fixtures.a)), 'Expected Gym A record').toBe(true);
});
