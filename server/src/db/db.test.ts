import { afterAll, beforeEach, expect, it } from 'vitest';
import { pool } from '../config/db';
import { resetDb } from '../test/helpers';

beforeEach(resetDb);

afterAll(async () => {
  await pool.end();
});

it('seeds the contract totals', async () => {
  const { rows } = await pool.query(`
    SELECT
      (SELECT count(*)::int FROM gym) AS gyms,
      (SELECT count(*)::int FROM app_user) AS users,
      (SELECT count(*)::int FROM membership) AS memberships,
      (SELECT count(*)::int FROM payment) AS payments,
      (SELECT count(*)::int FROM group_class) AS classes,
      (SELECT count(*)::int FROM exercise) AS exercises
  `);

  expect(rows).toEqual([
    { gyms: 2, users: 17, memberships: 12, payments: 12, classes: 6, exercises: 4 },
  ]);
});

it('rejects a second non-cancelled booking for the same class and member', async () => {
  const insertBooking = `
    INSERT INTO booking (gym_id, class_id, member_id, status)
    SELECT class.gym_id, class.class_id, member.user_id, $1
    FROM group_class AS class
    JOIN app_user AS member ON member.gym_id = class.gym_id
    WHERE class.name = $2 AND member.email = $3
  `;
  const first = await pool.query(
    insertBooking,
    ['CONFIRMED', 'Spin Capacity-1', 'member1.a@gymbridge.test'],
  );
  expect(first.rowCount).toBe(1);

  await expect(
    pool.query(insertBooking, ['WAITLISTED', 'Spin Capacity-1', 'member1.a@gymbridge.test']),
  ).rejects.toMatchObject({ code: '23505', constraint: 'booking_one_active' });
});

it('rejects a class with capacity zero', async () => {
  await expect(pool.query(
    `INSERT INTO group_class (gym_id, trainer_id, name, start_time, capacity)
     SELECT gym_id, user_id, $1, now(), $2 FROM app_user WHERE email = $3`,
    ['Zero Capacity', 0, 'trainer.a@gymbridge.test'],
  )).rejects.toMatchObject({ code: '23514' });
});

it('rejects a platform admin with a gym', async () => {
  await expect(pool.query(
    `INSERT INTO app_user (gym_id, name, email, password_hash, role)
     SELECT gym_id, $1, $2, password_hash, $3 FROM app_user WHERE email = $4`,
    ['Invalid Admin', 'invalid.admin@gymbridge.test', 'PLATFORM_ADMIN', 'admin.a@gymbridge.test'],
  )).rejects.toMatchObject({ code: '23514' });
});

it('rejects a second current training plan for the same member', async () => {
  const insertPlan = `
    INSERT INTO training_plan (gym_id, member_id, trainer_id, version, start_date, is_current)
    SELECT gym_id, user_id, assigned_trainer_id, $1, CURRENT_DATE, $2
    FROM app_user WHERE email = $3
  `;
  const first = await pool.query(insertPlan, [1, true, 'member1.a@gymbridge.test']);
  expect(first.rowCount).toBe(1);

  await expect(
    pool.query(insertPlan, [2, true, 'member1.a@gymbridge.test']),
  ).rejects.toMatchObject({ code: '23505', constraint: 'plan_one_current' });
});
