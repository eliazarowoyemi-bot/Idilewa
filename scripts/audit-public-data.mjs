#!/usr/bin/env node
/**
 * Re-checks what an anonymous visitor can reach in Supabase using only the
 * public anon key that ships in the browser bundle. Run it after any schema or
 * policy change: every table must answer 401 (no policy) or 200 with 0 rows.
 *
 *   node scripts/audit-public-data.mjs
 */
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../src/supabaseClient.js', import.meta.url), 'utf8');
const url = source.match(/url:\s*"(https:\/\/[^"]+)"/)?.[1]?.replace(/\/+$/, '');
const key = source.match(/anonKey:\s*"([^"]+)"/)?.[1];

if (!url || !key) {
  console.error('Could not read the public Supabase URL and anon key from src/supabaseClient.js');
  process.exit(2);
}

const TABLES = [
  'ai_conversation_messages', 'ai_conversations', 'ai_language_knowledge', 'billing_webhook_events',
  'children', 'code_submissions', 'community_proverbs', 'educator_connection_requests',
  'educator_invites', 'educator_zoom_meetings', 'family_reward_requests', 'family_reward_settings',
  'family_task_alarms', 'family_task_notifications', 'family_task_push_subscriptions', 'family_tasks',
  'guardian_access_requests', 'lesson_bookings', 'lesson_feedback', 'parent_consents', 'payments',
  'profiles', 'progress', 'subscriptions', 'tutor_messages', 'tutor_teaching_requests',
  'voice_submissions', 'zoom_sessions',
];

async function probe(table) {
  const response = await fetch(`${url}/rest/v1/${table}?select=*&limit=2`, {
    headers: { apikey: key, Authorization: `Bearer ${key}` },
  });
  if (response.status !== 200) return { table, status: response.status, rows: null };
  const body = await response.json();
  return { table, status: 200, rows: Array.isArray(body) ? body.length : 0 };
}

const results = await Promise.all(TABLES.map(probe));
const leaks = results.filter((row) => row.status === 200 && row.rows > 0);

for (const row of results) {
  const verdict = row.status !== 200 ? 'locked' : row.rows === 0 ? 'locked (policy returns nothing)' : 'EXPOSED';
  console.log(`${row.table.padEnd(32)} ${String(row.status).padEnd(4)} ${verdict}`);
}

console.log('');
if (leaks.length) {
  console.error(`FAIL: ${leaks.length} table(s) readable with the public key: ${leaks.map((l) => l.table).join(', ')}`);
  process.exit(1);
}
console.log(`PASS: no table returns rows to an anonymous caller (${results.length} checked).`);
