// Always creates disposable in-memory PostgreSQL. No production connection is accepted.
import { PGlite } from '@electric-sql/pglite';
import { readFileSync, readdirSync } from 'node:fs';
const db = new PGlite();
let currentStep = 'bootstrap';
try {
  await db.exec(readFileSync('tests/bootstrap.sql', 'utf8'));
  const folders = await db.query("select storage.foldername('channel/user/file.png') as nested, storage.foldername('file.png') as root");
  if (JSON.stringify(folders.rows[0].nested) !== '["channel","user"]' || folders.rows[0].root.length !== 0) {
    throw new Error('Storage foldername emulation does not match the Storage path contract');
  }
  for (const name of readdirSync('supabase/migrations').filter(name => name.endsWith('.sql')).sort()) {
    currentStep = `migration ${name}`;
    await db.exec(readFileSync(`supabase/migrations/${name}`, 'utf8'));
    console.log(`PASS migration ${name}`);
  }
  currentStep = '0009 readiness';
  const readiness = await db.exec(readFileSync('supabase/verification/0009_readiness.sql', 'utf8'));
  if (!readiness[0].rows.every(row => row.table_exists && row.rls_enabled) ||
      !readiness[1].rows.every(row => row.rpc_exists) ||
      readiness[2].rows.length !== 3 || !readiness[2].rows.every(row => row.private_bucket) ||
      readiness.at(-1).rows[0].anon_can_read_answers || readiness.at(-1).rows[0].student_can_read_answers) {
    throw new Error('0009 readiness or answer-protection check failed');
  }
  console.log('PASS read-only 0009 readiness checks');
  currentStep = '0010/0011 readiness';
  const preflight = await db.exec(readFileSync('supabase/verification/0010_0011_preflight_readiness.sql', 'utf8'));
  const combined = preflight[0].rows[0].preflight_readiness;
  if (!Object.values(combined.markers).every(Boolean) ||
      !Object.values(combined.migration_level).every(Boolean) ||
      !Object.values(combined.readiness.rpcs_present).every(Boolean) ||
      combined.readiness.anon_can_read_correct_index || combined.readiness.student_can_read_correct_index ||
      combined.readiness.anon_can_run_exam_status || combined.readiness.anon_can_run_abandon_open_exam ||
      !combined.readiness.buckets.every(bucket => bucket.private)) {
    throw new Error('0010/0011 combined readiness or answer-protection check failed');
  }
  console.log('PASS read-only 0010/0011 readiness checks (isolated DB; not live readiness)');
  let failedRegressions = 0;
  for (const name of readdirSync('supabase/tests').filter(name => name.endsWith('.sql')).sort()) {
    currentStep = `regression ${name}`;
    console.log(`RUN ${currentStep}`);
    try {
      await db.exec(readFileSync(`supabase/tests/${name}`, 'utf8'));
      console.log(`PASS regression ${name}`);
    } catch (error) {
      failedRegressions++;
      console.error(`FAIL ${currentStep}:`, error.message, error.where ?? '');
      // Regression files use disposable transactions; recover the connection, never
      // suppress the failed assertion or broaden production grants/policies.
      await db.exec('rollback');
    }
  }
  if (failedRegressions) {
    currentStep = 'regression suite';
    throw new Error(`${failedRegressions} SQL regression file(s) failed`);
  }
} catch (error) {
  console.error(`FAIL ${currentStep}:`, error.message, error.where ?? '');
  process.exitCode = 1;
} finally {
  await db.close();
}
