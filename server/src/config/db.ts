import { Pool, type PoolClient } from 'pg';
import { config } from './env';

export const pool = new Pool({
  connectionString:
    config.NODE_ENV === 'test' ? config.TEST_DATABASE_URL : config.DATABASE_URL,
});

export async function withTransaction<T>(
  fn: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  let discardClient = false;

  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch {
      discardClient = true;
    }
    throw error;
  } finally {
    client.release(discardClient);
  }
}
