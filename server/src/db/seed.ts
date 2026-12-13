import { randomUUID } from 'node:crypto';
import { hash } from 'bcryptjs';
import { DatabaseError } from 'pg';
import { pool, withTransaction } from '../config/db';

export async function seedDb(): Promise<void> {
  const passwordHash = await hash('Passw0rd!', 10);
  const gyms = [
    { name: 'Alpha Gym', label: 'A', suffix: 'a' },
    { name: 'Beta Gym', label: 'B', suffix: 'b' },
  ].map((gym) => ({ ...gym, id: randomUUID(), trainerId: randomUUID() }));

  const members = gyms.flatMap((gym) =>
    Array.from({ length: 6 }, (_, index) => {
      const number = index + 1;
      return {
        user: {
          user_id: randomUUID(),
          gym_id: gym.id,
          name: `Member ${number} ${gym.label}`,
          email: `member${number}.${gym.suffix}@gymbridge.test`,
          role: 'MEMBER',
          assigned_trainer_id: gym.trainerId,
        },
        expired: number === 6,
      };
    }),
  );

  const users = [
    {
      user_id: randomUUID(),
      gym_id: null,
      name: 'Platform Admin',
      email: 'platform@gymbridge.test',
      role: 'PLATFORM_ADMIN',
      assigned_trainer_id: null,
    },
    ...gyms.flatMap((gym) => [
      {
        user_id: randomUUID(),
        gym_id: gym.id,
        name: `Admin ${gym.label}`,
        email: `admin.${gym.suffix}@gymbridge.test`,
        role: 'GYM_ADMIN',
        assigned_trainer_id: null,
      },
      {
        user_id: gym.trainerId,
        gym_id: gym.id,
        name: `Trainer ${gym.label}`,
        email: `trainer.${gym.suffix}@gymbridge.test`,
        role: 'TRAINER',
        assigned_trainer_id: null,
      },
    ]),
    ...members.map(({ user }) => user),
  ];

  const memberships = members.map(({ user, expired }) => ({
    gym_id: user.gym_id,
    member_id: user.user_id,
    start_offset: expired ? -90 : -30,
    end_offset: expired ? -5 : 60,
    status: expired ? 'EXPIRED' : 'ACTIVE',
  }));

  await withTransaction(async (client) => {
    await client.query(`
      TRUNCATE gym, app_user, membership, payment, group_class, booking,
               exercise, training_plan, plan_exercise, workout_log
      RESTART IDENTITY CASCADE
    `);
    await client.query(
      'INSERT INTO gym (gym_id, name) VALUES ($1, $2), ($3, $4)',
      gyms.flatMap((gym) => [gym.id, gym.name]),
    );
    await client.query(
      `INSERT INTO app_user
         (user_id, gym_id, name, email, password_hash, role, assigned_trainer_id)
       SELECT user_id, gym_id, name, email, $2, role, assigned_trainer_id
       FROM jsonb_to_recordset($1::jsonb) AS seed(
         user_id uuid, gym_id uuid, name text, email text, role user_role,
         assigned_trainer_id uuid
       )`,
      [JSON.stringify(users), passwordHash],
    );
    await client.query(
      `INSERT INTO membership (gym_id, member_id, package, start_date, end_date, status)
       SELECT gym_id, member_id, $2, CURRENT_DATE + start_offset,
              CURRENT_DATE + end_offset, status
       FROM jsonb_to_recordset($1::jsonb) AS seed(
         gym_id uuid, member_id uuid, start_offset int, end_offset int,
         status membership_status
       )`,
      [JSON.stringify(memberships), 'Monthly'],
    );
    await client.query(
      `INSERT INTO payment (gym_id, membership_id, amount, method)
       SELECT gym_id, membership_id, $1, $2 FROM membership`,
      [500, 'cash'],
    );
    await client.query(
      `INSERT INTO group_class (gym_id, trainer_id, name, start_time, capacity, status)
       SELECT trainer.gym_id, trainer.user_id, seed.name,
              now() + seed.days_ahead * INTERVAL '1 day', seed.capacity, $4
       FROM app_user AS trainer
       CROSS JOIN unnest($1::text[], $2::int[], $3::int[]) AS seed(name, days_ahead, capacity)
       WHERE trainer.role = $5`,
      [['Spin Capacity-1', 'Yoga', 'HIIT'], [2, 3, 4], [1, 10, 2], 'OPEN', 'TRAINER'],
    );
    await client.query(
      'INSERT INTO exercise (name) VALUES ($1), ($2), ($3), ($4)',
      ['Squat', 'Bench Press', 'Deadlift', 'Pull-up'],
    );
  });
}

if (require.main === module) {
  void seedDb()
    .finally(() => pool.end())
    .then(
      () => console.log('Seed complete.'),
      (error: unknown) => {
        console.error('Database seed failed.', error instanceof DatabaseError ? error.code : '');
        process.exitCode = 1;
      },
    );
}
