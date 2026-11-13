// Always creates disposable in-memory PostgreSQL. No production connection is accepted.
import { PGlite } from '@electric-sql/pglite';
import { readFileSync, readdirSync } from 'node:fs';
const db = new PGlite();
try {
  await db.exec(readFileSync('tests/bootstrap.sql', 'utf8'));
  for (const name of readdirSync('supabase/migrations').sort()) {
    await db.exec(readFileSync(`supabase/migrations/${name}`, 'utf8'));
    console.log(`PASS migration ${name}`);
  }
  const readiness = await db.exec(readFileSync('supabase/verification/0009_readiness.sql', 'utf8'));
  if (!readiness[0].rows.every(row => row.table_exists && row.rls_enabled) ||
      !readiness[1].rows.every(row => row.rpc_exists) ||
      readiness[2].rows.length !== 3 || !readiness[2].rows.every(row => row.private_bucket) ||
      readiness.at(-1).rows[0].anon_can_read_answers || readiness.at(-1).rows[0].student_can_read_answers) {
    throw new Error('0009 readiness or answer-protection check failed');
  }
  console.log('PASS read-only 0009 readiness checks');
  for (const name of readdirSync('supabase/tests').sort()) {
    await db.exec(readFileSync(`supabase/tests/${name}`, 'utf8'));
    console.log(`PASS regression ${name}`);
  }
} catch (error) {
  console.error(error.message, error.where ?? '');
  process.exitCode = 1;
} finally {
  await db.close();
}
