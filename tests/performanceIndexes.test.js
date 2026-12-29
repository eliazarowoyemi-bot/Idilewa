import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sql = readFileSync(
  path.join(root, 'supabase/migrations/20261229120000_performance_indexes.sql'),
  'utf8',
);

const indexes = [
  ['profiles_role_created_idx', 'public.profiles', 'role, created_at DESC'],
  ['profiles_directory_name_idx', 'public.profiles', 'tutor_directory_listed, role, name'],
  ['educator_zoom_meetings_educator_start_idx', 'public.educator_zoom_meetings', 'educator_id, start_at DESC'],
  ['educator_zoom_meetings_child_start_idx', 'public.educator_zoom_meetings', 'child_id, start_at DESC'],
  ['zoom_sessions_status_start_idx', 'public.zoom_sessions', 'status, start_at'],
  ['lesson_bookings_learner_status_starts_idx', 'public.lesson_bookings', 'learner_id, status, starts_at DESC'],
  ['lesson_bookings_educator_status_starts_idx', 'public.lesson_bookings', 'educator_id, status, starts_at DESC'],
  ['family_tasks_parent_status_created_idx', 'public.family_tasks', 'parent_id, status, created_at DESC'],
  ['tutor_messages_pair_created_idx', 'public.tutor_messages', 'learner_id, educator_id, created_at DESC'],
  ['ai_conversations_user_created_idx', 'public.ai_conversations', 'user_id, created_at DESC'],
];

test('the performance migration adds an index for every searched and sorted column', () => {
  for (const [name, table, columns] of indexes) {
    const pattern = new RegExp(
      `CREATE INDEX IF NOT EXISTS ${name}\\s+ON ${table.replace('.', '\\.')} \\(${columns.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\)`,
      'i',
    );
    assert.match(sql, pattern, `${name} must index ${table} (${columns})`);
  }
});

test('the performance migration is additive and safe to re-run', () => {
  const creates = sql.match(/CREATE INDEX IF NOT EXISTS/g) || [];
  assert.equal(creates.length, indexes.length);
  assert.doesNotMatch(sql, /DROP INDEX/i);
  assert.doesNotMatch(sql, /CREATE UNIQUE INDEX/i);
});
