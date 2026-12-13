import { afterAll, expect, it } from 'vitest';
import { pool } from '../config/db';
import { runConcurrencyCheck } from './concurrency';

afterAll(async () => {
  await pool.end();
});

it('confirms one booking and waitlists four in each of five concurrent runs', async () => {
  for (let run = 1; run <= 5; run++) {
    expect(await runConcurrencyCheck(), `Concurrency run ${run}`).toEqual({ confirmed: 1, waitlisted: 4 });
  }
}, 30_000);
