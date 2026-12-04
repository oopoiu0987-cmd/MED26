// Disposable in-memory PostgreSQL only: no network connection or production credentials.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const A = '00000000-0000-0000-0000-000000000001';
const B = '00000000-0000-0000-0000-000000000002';
const C = '00000000-0000-0000-0000-000000000003';
const migrations = ['0013_focus_rooms.sql', '0014_focus_stats_achievements.sql', '0026_focus_room_flow_and_flower_trees.sql', '0027_focus_room_five_hour_limit.sql'];
const fix = () => readFileSync('supabase/migrations/0030_focus_audit_fixes.sql', 'utf8');
async function fixture(patched = false) {
  const db = new PGlite();
  // Mirror the relevant real profiles RLS contract without loading unrelated domains.
  await db.exec(`
    create role anon nologin; create role authenticated nologin;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    grant usage on schema public,auth to anon,authenticated;
    create table public.profiles(id uuid primary key,full_name text,email text);
    insert into public.profiles values ('${A}','Student A','a@private.test'),('${B}','Student B','b@private.test'),('${C}','Student C','c@private.test');
    alter table public.profiles enable row level security;
    grant select on public.profiles to authenticated;
    create policy profiles_select on public.profiles for select to authenticated using(id=auth.uid());
  `);
  for (const migration of migrations) await db.exec(readFileSync(`supabase/migrations/${migration}`, 'utf8'));
  if (patched) await db.exec(fix());
  return db;
}
async function asUser(db, user = A) { await db.exec(`reset role; set role authenticated; select set_config('request.jwt.claim.sub','${user}',false)`); }
async function admin(db) { await db.exec('reset role'); }
async function scalar(db, sql, params = []) { return Object.values((await db.query(sql, params)).rows[0])[0]; }
async function room(db) {
  await asUser(db);
  const id = await scalar(db, "select public.create_focus_room('Study room')");
  const code = await scalar(db, 'select invite_code from public.focus_rooms where id=$1', [id]);
  await asUser(db, B); await scalar(db, 'select public.join_focus_room($1)', [code]);
  await asUser(db);
  return { id, code };
}
async function start(db, id, seconds = 60, tree = 'sprout') { return scalar(db, 'select public.start_focus_session($1,$2,$3)', [id, seconds, tree]); }
async function expire(db, session, seconds = 60) {
  await admin(db);
  await db.query("update public.focus_sessions set started_at=clock_timestamp()-make_interval(secs=>$2+1),created_at=clock_timestamp()-make_interval(secs=>$2+1),ends_at=clock_timestamp()-interval '1 second' where id=$1", [session, seconds]);
  await db.query('update public.focus_session_members set joined_at=(select started_at from public.focus_sessions where id=$1) where session_id=$1', [session]);
  await asUser(db);
}
async function rejectsCode(task, code) { await assert.rejects(task, (error) => error.code === code); }

// Proofs intentionally run against the original four migrations, not the repaired schema.
test('baseline proves profile filtering, stuck participant, late give-up, and anon EXECUTE defects', async () => {
  const db = await fixture();
  try {
    const { id } = await room(db);
    const session = await start(db, id);
    assert.equal(await scalar(db, 'select count(*) from public.focus_room_members where room_id=$1', [id]), 2);
    assert.equal(await scalar(db, 'select count(*) from public.focus_room_members m join public.profiles p on p.id=m.user_id where m.room_id=$1', [id]), 1);
    assert.equal(await scalar(db, "select has_function_privilege('anon','public.create_focus_room(text)','execute')"), true);
    assert.equal(await scalar(db, 'select public.is_focus_member($1,$2)', [id, B]), true);
    await db.exec("set role anon; select set_config('request.jwt.claim.sub','',false)");
    assert.equal(await scalar(db, 'select public.is_focus_member($1,$2)', [id, B]), true, 'anon can probe arbitrary room membership in the original helper');
    await expire(db, session);
    await db.query('select public.complete_focus_session($1)', [session]);
    assert.equal(await scalar(db, 'select status from public.focus_session_members where session_id=$1 and user_id=$2', [session, B]), 'focusing');
    await db.query('select public.give_up_focus_session($1)', [session]);
    assert.equal(await scalar(db, 'select status from public.focus_session_members where session_id=$1 and user_id=$2', [session, A]), 'gave_up');
    assert.equal(await scalar(db, 'select status from public.focus_sessions where id=$1', [session]), 'completed');
  } finally { await db.close(); }
});

test('baseline proves five-sessions badge can be awarded after just one long session', async () => {
  const db = await fixture();
  try {
    const { id } = await room(db);
    const session = await start(db, id, 7500);
    await expire(db, session, 7500);
    await db.query('select public.complete_focus_session($1)', [session]);
    assert.equal(await scalar(db, "select count(*) from public.focus_user_achievements where achievement_code='five_sessions'"), 1);
  } finally { await db.close(); }
});

test('repaired scoped RPCs retain peer names, protect emails, and deny outsiders', async () => {
  const db = await fixture(true);
  try {
    const { id, code } = await room(db);
    const session = await start(db, id, 60, 'lavender');
    const members = (await db.query('select * from public.get_focus_room_members($1)', [id])).rows;
    assert.equal(members.length, 2);
    assert.deepEqual(members.map((m) => m.profile.full_name).sort(), ['Student A', 'Student B']);
    assert.ok(members.every((m) => m.profile.email === null));
    assert.equal(await scalar(db, 'select count(*) from public.profiles'), 1, 'profile RLS was not broadened');
    assert.equal(await scalar(db, 'select count(*) from public.get_focus_session_members($1)', [session]), 2);
    assert.equal(await scalar(db, 'select public.is_focus_member($1,$2)', [id, B]), false, 'no arbitrary-user membership probing');
    await asUser(db, C);
    assert.equal(await scalar(db, 'select count(*) from public.focus_sessions where room_id=$1', [id]), 0);
    await rejectsCode(() => db.query('select * from public.get_focus_room_members($1)', [id]), '42501');
    await rejectsCode(() => db.query('select * from public.get_focus_session_members($1)', [session]), '42501');
    await rejectsCode(() => start(db, id), '42501');
    await rejectsCode(() => db.query('select public.complete_focus_session($1)', [session]), '42501');
    await rejectsCode(() => db.query('select public.give_up_focus_session($1)', [session]), '42501');
    await scalar(db, 'select public.join_focus_room($1)', [code]);
    assert.equal(await scalar(db, 'select count(*) from public.get_focus_session_members($1)', [session]), 3, 'late room join enrolls in active session');
    assert.equal(await scalar(db, 'select public.join_focus_room($1)', [code]), id);
    assert.equal(await scalar(db, 'select count(*) from public.get_focus_session_members($1)', [session]), 3, 'join is idempotent');
  } finally { await db.close(); }
});

test('repaired starts validate boundaries, serialize with room locks, and enforce one running row', async () => {
  const db = await fixture(true);
  try {
    const { id } = await room(db);
    for (const duration of [null, 0, 59, 18001]) await rejectsCode(() => start(db, id, duration), '22023');
    const session = await start(db, id, 18000, 'rose');
    assert.equal(await start(db, id, 60, 'pine'), session);
    assert.equal(await scalar(db, 'select count(*) from public.focus_sessions where room_id=$1', [id]), 1);
    assert.equal(await scalar(db, 'select duration_seconds from public.focus_sessions where id=$1', [session]), 18000);
    assert.equal(await scalar(db, 'select tree from public.focus_sessions where id=$1', [session]), 'rose');
    await rejectsCode(() => db.query('select public.complete_focus_session($1)', [session]), '22023');
    const definition = await scalar(db, "select pg_get_functiondef('public.start_focus_session(uuid,integer,text)'::regprocedure)");
    assert.match(definition, /focus_rooms[\s\S]*for update/i);
    await admin(db);
    await rejectsCode(() => db.query('insert into public.focus_sessions(room_id,created_by,duration_seconds,ends_at) values($1,$2,60,clock_timestamp()+interval \'60 seconds\')', [id, A]), '23505');
    await expire(db, session, 18000);
    const next = await start(db, id, 60);
    assert.notEqual(next, session);
    assert.equal(await scalar(db, 'select status from public.focus_sessions where id=$1', [session]), 'completed');
    assert.equal(await scalar(db, 'select count(*) from public.focus_sessions where room_id=$1 and status=\'running\'', [id]), 1);
  } finally { await db.close(); }
});

test('repaired completion settles every member once and terminal give-up cannot corrupt success', async () => {
  const db = await fixture(true);
  try {
    const { id } = await room(db);
    const session = await start(db, id);
    await expire(db, session);
    await db.query('select public.complete_focus_session($1)', [session]);
    await db.query('select public.complete_focus_session($1)', [session]);
    await asUser(db, B);
    await db.query('select public.complete_focus_session($1)', [session]);
    await db.query('select public.give_up_focus_session($1)', [session]);
    assert.equal(await scalar(db, 'select count(*) from public.get_focus_session_members($1) where status=\'completed\'', [session]), 2);
    const analytics = await scalar(db, "select public.get_focus_analytics('week')");
    assert.equal(analytics.total_focus_seconds, 60);
    assert.equal(analytics.successful_sessions, 1);
    assert.equal(analytics.points, 10);
    assert.equal(analytics.success_rate, 100);
    assert.equal(analytics.daily[0].minutes, 1);
    await asUser(db);
    assert.equal(await scalar(db, 'select points from public.focus_user_stats'), 10);
    const late = await start(db, id);
    await expire(db, late);
    await db.query('select public.give_up_focus_session($1)', [late]);
    assert.equal(await scalar(db, 'select status from public.focus_sessions where id=$1', [late]), 'completed', 'give-up after deadline completes instead of withering');
    assert.equal(await scalar(db, 'select points from public.focus_user_stats'), 20);
  } finally { await db.close(); }
});

test('repaired withering settles all participants and cannot later be completed or double-counted', async () => {
  const db = await fixture(true);
  try {
    const { id } = await room(db);
    const session = await start(db, id);
    await db.query('select public.give_up_focus_session($1)', [session]);
    await db.query('select public.give_up_focus_session($1)', [session]);
    await expire(db, session);
    await db.query('select public.complete_focus_session($1)', [session]);
    assert.equal(await scalar(db, 'select status from public.focus_sessions where id=$1', [session]), 'withered');
    assert.equal(await scalar(db, 'select count(*) from public.get_focus_session_members($1) where status=\'gave_up\'', [session]), 2);
    const analytics = await scalar(db, "select public.get_focus_analytics('month')");
    assert.equal(analytics.total_focus_seconds, 0);
    assert.equal(analytics.points, 0);
    assert.equal(analytics.withered_sessions, 1);
    assert.equal(analytics.success_rate, 0);
  } finally { await db.close(); }
});

test('repaired achievement conditions match descriptions, not just points', async () => {
  const db = await fixture(true);
  try {
    const { id } = await room(db);
    const long = await start(db, id, 7500);
    await expire(db, long, 7500); await db.query('select public.complete_focus_session($1)', [long]);
    assert.equal(await scalar(db, "select count(*) from public.focus_user_achievements where achievement_code='five_sessions'"), 0);
    assert.equal(await scalar(db, "select count(*) from public.focus_user_achievements where achievement_code='one_hour'"), 1);
    for (let i = 0; i < 4; i++) {
      const short = await start(db, id); await expire(db, short); await db.query('select public.complete_focus_session($1)', [short]);
    }
    assert.equal(await scalar(db, "select count(*) from public.focus_user_achievements where achievement_code='five_sessions'"), 1);
    assert.equal(await scalar(db, 'select successful_sessions from public.focus_user_stats'), 5);
    const points = await scalar(db, 'select points from public.focus_user_stats');
    const toLevelTen = 100 * 9 ** 2 - points - 2 * (18000 / 6);
    for (const duration of [18000, 18000, toLevelTen * 6]) {
      const session = await start(db, id, duration); await expire(db, session, duration); await db.query('select public.complete_focus_session($1)', [session]);
    }
    assert.equal(await scalar(db, 'select level from public.focus_user_stats'), 10);
    assert.equal(await scalar(db, "select count(*) from public.focus_user_achievements where achievement_code='focus_master'"), 1, 'master unlocks at level 10, even below the old 9000-point threshold');
    await asUser(db, C);
    const fresh = await scalar(db, "select public.get_focus_analytics('week')");
    assert.equal(fresh.level, 1); assert.equal(fresh.points, 0); assert.deepEqual(fresh.daily, []);
  } finally { await db.close(); }
});

test('late participants receive only their actual remaining focus time and UTC buckets are stable', async () => {
  const db = await fixture(true);
  try {
    const { id } = await room(db);
    const session = await start(db, id, 120);
    await expire(db, session, 120);
    await admin(db);
    await db.query("update public.focus_session_members set joined_at=(select ends_at-interval '30 seconds' from public.focus_sessions where id=$1) where session_id=$1 and user_id=$2", [session, B]);
    await asUser(db);
    await db.query('select public.complete_focus_session($1)', [session]);
    assert.equal((await scalar(db, "select public.get_focus_analytics('week')")).total_focus_seconds, 120);
    await asUser(db, B);
    const analytics = await scalar(db, "select public.get_focus_analytics('week')");
    assert.equal(analytics.total_focus_seconds, 30);
    assert.equal(analytics.points, 5);
    assert.equal(analytics.daily[0].minutes, 0);
    await db.exec("set time zone 'Pacific/Honolulu'");
    const alternate = await scalar(db, "select public.get_focus_analytics('week')");
    assert.equal(Date.parse(alternate.from), Date.parse(analytics.from));
    assert.deepEqual(alternate.daily, analytics.daily);
  } finally { await db.close(); }
});

test('repaired function privileges close anon/PUBLIC execution and hide internal repair helpers', async () => {
  const db = await fixture(true);
  try {
    const functions = ['is_focus_member(uuid,uuid)', 'is_focus_owner(uuid,uuid)', 'create_focus_room(text)', 'join_focus_room(text)', 'start_focus_session(uuid,integer,text)', 'give_up_focus_session(uuid)', 'complete_focus_session(uuid)', 'get_focus_analytics(text)', 'get_focus_room_members(uuid)', 'get_focus_session_members(uuid)'];
    for (const signature of functions) {
      assert.equal(await scalar(db, "select has_function_privilege('anon',$1,'execute')", [`public.${signature}`]), false, signature);
      assert.equal(await scalar(db, "select has_function_privilege('authenticated',$1,'execute')", [`public.${signature}`]), true, signature);
    }
    for (const signature of ['refresh_focus_progress()', 'rebuild_focus_progress(uuid)', 'focus_member_seconds(integer,timestamptz,timestamptz,timestamptz)']) {
      assert.equal(await scalar(db, "select has_function_privilege('authenticated',$1,'execute')", [`public.${signature}`]), false, signature);
      assert.equal(await scalar(db, "select has_function_privilege('anon',$1,'execute')", [`public.${signature}`]), false, signature);
    }
    await db.exec("set role anon; select set_config('request.jwt.claim.sub','',false)");
    await rejectsCode(() => db.query("select public.create_focus_room('blocked')"), '42501');
    await rejectsCode(() => db.query("select public.get_focus_analytics('week')"), '42501');
    await asUser(db); await rejectsCode(() => db.query('select public.rebuild_focus_progress($1)', [A]), '42501');
  } finally { await db.close(); }
});

test('migration repairs old focusing/expired/duplicate rows, retains history, and can be reapplied', async () => {
  const db = await fixture();
  try {
    const { id } = await room(db);
    const completed = await start(db, id); await expire(db, completed); await db.query('select public.complete_focus_session($1)', [completed]);
    await db.query('select public.give_up_focus_session($1)', [completed]);
    const expired = await start(db, id); await expire(db, expired);
    const active = await start(db, id);
    await admin(db);
    const duplicate = await scalar(db, "insert into public.focus_sessions(room_id,created_by,duration_seconds,started_at,ends_at) values($1,$2,60,clock_timestamp()+interval '1 second',clock_timestamp()+interval '60 seconds') returning id", [id, A]);
    await db.query('insert into public.focus_session_members(session_id,user_id) values($1,$2)', [duplicate, A]);
    const before = await scalar(db, 'select count(*) from public.focus_sessions');
    await db.exec(fix());
    assert.equal(await scalar(db, 'select count(*) from public.focus_sessions'), before);
    assert.equal(await scalar(db, 'select status from public.focus_sessions where id=$1', [expired]), 'completed');
    assert.equal(await scalar(db, 'select status from public.focus_sessions where id=$1', [active]), 'cancelled');
    assert.equal(await scalar(db, 'select count(*) from public.focus_session_members where session_id=$1 and status=\'completed\'', [completed]), 2);
    assert.equal(await scalar(db, 'select count(*) from public.focus_sessions where status=\'running\''), 1);
    assert.equal(await scalar(db, 'select sum(points) from public.focus_user_stats'), 40);
    await db.exec(fix());
    assert.equal(await scalar(db, 'select sum(points) from public.focus_user_stats'), 40);
    await asUser(db);
    await rejectsCode(() => db.query("select public.create_focus_room('')"), '22023');
    await rejectsCode(() => db.query("select public.join_focus_room('bad')"), '22023');
    await rejectsCode(() => db.query("select public.join_focus_room('ZZZZZZ')"), 'P0002');
    await admin(db); await db.query('update public.focus_rooms set archived_at=clock_timestamp() where id=$1', [id]);
    await asUser(db); await rejectsCode(() => start(db, id), 'P0002');
  } finally { await db.close(); }
});
