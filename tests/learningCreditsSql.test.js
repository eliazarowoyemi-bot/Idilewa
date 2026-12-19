import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

/**
 * Runs the real migration against a real Postgres (PGlite) so the limit rule is
 * proven in SQL, not just in the JavaScript that calls it. The manual version of
 * this check needed a human to paste SQL into the Supabase editor and read the
 * result; this runs on every `npm test`.
 */
let PGlite = null;
try {
  ({ PGlite } = await import('@electric-sql/pglite'));
} catch {
  PGlite = null;
}

const MIGRATION = new URL('../supabase/migrations/20261216000000_learning_credits.sql', import.meta.url);
const CHILD = '11111111-1111-1111-1111-111111111111';
const SIBLING = '33333333-3333-3333-3333-333333333333';
const skip = PGlite ? false : 'install dev dependencies to run the SQL tests';

let shared = null;

/** One database for the file; tests stay apart by using their own dates. */
async function freshDatabase() {
  if (shared) return shared;
  const db = await PGlite.create();
  await db.exec(`
    CREATE ROLE anon;
    CREATE ROLE authenticated;
    CREATE ROLE service_role;
    CREATE TABLE public.children (
      id UUID PRIMARY KEY,
      parent_user_id UUID,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
  await db.exec(await readFile(MIGRATION, 'utf8'));
  await db.exec(`
    INSERT INTO public.children (id, parent_user_id)
    VALUES ('${CHILD}', gen_random_uuid()), ('${SIBLING}', gen_random_uuid());
  `);
  shared = db;
  return db;
}

async function spend(db, { childId = CHILD, date = '2026-12-16', cost, limit = 1000 } = {}) {
  const { rows } = await db.query(
    'SELECT * FROM public.consume_learning_credits($1, $2::date, $3, $4)',
    [childId, date, cost, limit],
  );
  return rows[0];
}

async function storedUsed(db, { childId = CHILD, date = '2026-12-16' } = {}) {
  const { rows } = await db.query(
    'SELECT credits_used FROM public.child_daily_credits WHERE child_id = $1 AND credit_date = $2::date',
    [childId, date],
  );
  return rows[0]?.credits_used ?? 0;
}

test('the spend that would cross the daily limit is refused and leaves the counter alone', { skip }, async () => {
  const db = await freshDatabase();
  const day = '2026-01-01';

  const first = await spend(db, { date: day, cost: 900 });
  assert.equal(first.allowed, true);
  assert.equal(first.used, 900);
  assert.equal(first.remaining, 100);

  const second = await spend(db, { date: day, cost: 900 });
  assert.equal(second.allowed, false, 'the second 900 would pass 1000 and must be refused');
  assert.equal(second.used, 900, 'a refusal must not move the counter');
  assert.equal(second.remaining, 100);

  assert.equal(await storedUsed(db, { date: day }), 900);
});

test('spending exactly the limit is allowed, and one credit beyond it is not', { skip }, async () => {
  const db = await freshDatabase();
  const day = '2026-01-02';

  const exact = await spend(db, { date: day, cost: 1000 });
  assert.equal(exact.allowed, true);
  assert.equal(exact.remaining, 0);

  const oneMore = await spend(db, { date: day, cost: 1 });
  assert.equal(oneMore.allowed, false);
  assert.equal(await storedUsed(db, { date: day }), 1000);
});

test('a new day starts from a full allowance', { skip }, async () => {
  const db = await freshDatabase();
  const day = '2026-01-03';

  assert.equal((await spend(db, { date: day, cost: 1000 })).allowed, true);
  assert.equal((await spend(db, { date: day, cost: 10 })).allowed, false);

  const tomorrow = await spend(db, { date: '2026-01-09', cost: 1000 });
  assert.equal(tomorrow.allowed, true);
  assert.equal(tomorrow.used, 1000);
  assert.equal(await storedUsed(db, { date: day }), 1000, 'yesterday keeps its count');
});

test('two children do not share a counter', { skip }, async () => {
  const db = await freshDatabase();
  const day = '2026-01-04';

  assert.equal((await spend(db, { date: day, cost: 1000 })).allowed, true);
  assert.equal((await spend(db, { date: day, cost: 10 })).allowed, false);

  const sibling = await spend(db, { childId: SIBLING, date: day, cost: 1000 });
  assert.equal(sibling.allowed, true, 'a sibling gets their own 1000');
  assert.equal(sibling.remaining, 0);
});

test('a nonsense cost or limit is refused instead of being stored', { skip }, async () => {
  const db = await freshDatabase();
  const day = '2026-01-05';

  assert.equal((await spend(db, { date: day, cost: -5 })).allowed, false);
  assert.equal((await spend(db, { date: day, cost: 10, limit: 0 })).allowed, false);
  assert.equal(await storedUsed(db, { date: day }), 0, 'nothing should have been written');
});

test('the counter is invisible to anon and only callable by the service role', { skip }, async () => {
  const db = await freshDatabase();
  const day = '2026-01-06';
  const { rows } = await db.query(`
    SELECT
      (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.child_daily_credits'::regclass) AS rls,
      has_table_privilege('anon', 'public.child_daily_credits', 'SELECT') AS anon_read,
      has_table_privilege('authenticated', 'public.child_daily_credits', 'SELECT') AS user_read,
      has_function_privilege('anon', 'public.consume_learning_credits(uuid,date,integer,integer)', 'EXECUTE') AS anon_exec,
      has_function_privilege('authenticated', 'public.consume_learning_credits(uuid,date,integer,integer)', 'EXECUTE') AS user_exec,
      has_function_privilege('service_role', 'public.consume_learning_credits(uuid,date,integer,integer)', 'EXECUTE') AS service_exec
  `);
  const row = rows[0];

  assert.equal(row.rls, true, 'row level security must be on');
  assert.equal(row.anon_read, false, 'a browser must not read another family\'s counters');
  assert.equal(row.user_read, false);
  assert.equal(row.anon_exec, false, 'a browser must not spend credits directly');
  assert.equal(row.user_exec, false);
  assert.equal(row.service_exec, true, 'the server must be able to spend');
});
