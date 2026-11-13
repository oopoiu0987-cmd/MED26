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
