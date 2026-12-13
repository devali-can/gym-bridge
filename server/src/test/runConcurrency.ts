process.env.NODE_ENV = 'test';

async function main() {
  const { pool } = await import('../config/db');
  try {
    const { runConcurrencyCheck } = await import('./concurrency');
    const { confirmed, waitlisted } = await runConcurrencyCheck();
    console.log(`confirmed ${confirmed}, waitlisted ${waitlisted}`);
    if (confirmed !== 1 || waitlisted !== 4) process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Concurrency check failed.');
  process.exitCode = 1;
});
