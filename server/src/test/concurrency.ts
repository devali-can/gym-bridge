import { once } from 'node:events';
import request from 'supertest';
import { z } from 'zod';
import { app } from '../app';
import { pool } from '../config/db';
import { resetDb } from './helpers';

const loginResult = z.object({ token: z.string().min(1) });

export async function runConcurrencyCheck(): Promise<{ confirmed: number; waitlisted: number }> {
  await resetDb();
  const { rows: [target] } = await pool.query<{ classId: string; gymId: string }>(
    `SELECT group_class.class_id AS "classId", gym.gym_id AS "gymId"
     FROM group_class JOIN gym ON gym.gym_id = group_class.gym_id
     WHERE gym.name = $1 AND group_class.name = $2 AND group_class.capacity = 1`,
    ['Alpha Gym', 'Spin Capacity-1'],
  );
  if (!target) throw new Error('The Gym A capacity-one class was not seeded.');

  const server = app.listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const client = request(server);
    const emails = [1, 2, 3, 4, 5].map((number) => `member${number}.a@gymbridge.test`);
    const tokens = await Promise.all(emails.map(async (email) => {
      const response = await client.post('/auth/login').send({ email, password: 'Passw0rd!' }).expect(200);
      return loginResult.parse(response.body).token;
    }));

    const responses = await Promise.all(tokens.map((token) =>
      client.post(`/classes/${target.classId}/book`).set('Authorization', `Bearer ${token}`),
    ));
    const { rows: [counts] } = await pool.query<{ confirmed: number; waitlisted: number }>(
      `SELECT count(*) FILTER (WHERE status = 'CONFIRMED')::int AS confirmed,
              count(*) FILTER (WHERE status = 'WAITLISTED')::int AS waitlisted
       FROM booking WHERE gym_id = $1 AND class_id = $2`,
      [target.gymId, target.classId],
    );
    for (const [index, response] of responses.entries()) {
      if (response.status !== 201) {
        throw new Error(
          `POST /classes/:id/book for ${emails[index]} returned HTTP ${response.status}. ` +
          `Database counts: confirmed ${counts.confirmed}, waitlisted ${counts.waitlisted}.`,
        );
      }
    }
    return counts;
  } finally {
    if (server.listening) {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve());
      });
    }
  }
}
