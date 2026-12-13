import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pool, withTransaction } from '../config/db';

const migrationsPath = join(__dirname, '../../src/db/migrations');
const lockSql = 'SELECT pg_advisory_xact_lock(hashtext($1))';
const lockName = 'gymbridge:schema_migrations';

export async function migrate(): Promise<void> {
  const entries = await readdir(migrationsPath, { withFileTypes: true });
  const filenames = entries
    .filter((entry) => entry.isFile() && entry.name.endsWith('.sql'))
    .map((entry) => entry.name)
    .sort();

  await withTransaction(async (client) => {
    await client.query(lockSql, [lockName]);
    await client.query(
      'CREATE TABLE IF NOT EXISTS schema_migrations (filename text PRIMARY KEY)',
    );
  });

  for (const filename of filenames) {
    await withTransaction(async (client) => {
      await client.query(lockSql, [lockName]);
      const previous = await client.query(
        'SELECT 1 FROM schema_migrations WHERE filename = $1',
        [filename],
      );
      if (previous.rowCount) return;

      const sql = await readFile(join(migrationsPath, filename), 'utf8');
      await client.query(sql);
      await client.query(
        'INSERT INTO schema_migrations (filename) VALUES ($1)',
        [filename],
      );
    });
  }
}

if (require.main === module) {
  void migrate()
    .finally(() => pool.end())
    .then(
      () => console.log('Migrations complete.'),
      (error: unknown) => {
        console.error('Migration failed.', error instanceof Error ? error.message : error);
        process.exitCode = 1;
      },
    );
}
