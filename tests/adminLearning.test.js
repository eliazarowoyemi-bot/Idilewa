import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import {
  countLanguages,
  getLearningOverview,
  languageLabel,
  learningSince,
  normalizeLearningDays,
  publicLearner,
  uniqueActorCount,
} from '../admin/server/learning.js';

const apiSource = await readFile(new URL('../admin/api/[...path].js', import.meta.url), 'utf8');
const learningSource = await readFile(new URL('../admin/server/learning.js', import.meta.url), 'utf8');
const frontendSource = await readFile(new URL('../admin/src/main.jsx', import.meta.url), 'utf8');
const readme = await readFile(new URL('../admin/README.md', import.meta.url), 'utf8');

test('learning ranges are bounded to the offered windows', () => {
  assert.equal(normalizeLearningDays(1), 1);
  assert.equal(normalizeLearningDays('7'), 7);
  assert.equal(normalizeLearningDays(30), 30);
  assert.equal(normalizeLearningDays(90), 90);
  assert.equal(normalizeLearningDays(2), 7);
  assert.equal(normalizeLearningDays('junk'), 7);
  assert.equal(normalizeLearningDays(-1), 7);
});

test('learning since is a UTC ISO window', () => {
  const now = new Date('2026-12-29T12:00:00.000Z');
  assert.equal(learningSince(7, now), '2026-12-22T12:00:00.000Z');
  assert.equal(learningSince(1, now), '2026-12-28T12:00:00.000Z');
});

test('language labels and mixes stay stable and sorted', () => {
  assert.equal(languageLabel('yo'), 'Yorùbá');
  assert.equal(languageLabel('ig'), 'Igbo');
  assert.equal(languageLabel('pcm'), 'Pidgin');
  assert.equal(languageLabel('xx'), 'xx');
  assert.equal(languageLabel(''), 'Unknown');
  assert.deepEqual(countLanguages(
    [{ target_lang: 'yo' }, { target_lang: 'yo' }],
    [{ language_code: 'ig' }],
    [{ meta: { language: 'yo' } }],
  ), [
    { code: 'yo', label: 'Yorùbá', count: 3 },
    { code: 'ig', label: 'Igbo', count: 1 },
  ]);
});

test('active learners count unique actors and public learners stay minimal', () => {
  assert.equal(uniqueActorCount([{ actor_id: 'a' }, { actor_id: 'a' }, { actor_id: 'b' }, { actor_id: null }]), 2);
  assert.equal(uniqueActorCount([]), 0);
  assert.deepEqual(publicLearner({ id: 'a', name: 'Ada', role: 'child', points: 10, streak: 2, email: 'ada@example.com' }), {
    id: 'a', name: 'Ada', role: 'child', points: 10, streak: 2,
  });
  assert.equal(publicLearner(null), null);
});

test('the learning API is read-only and audits the view', () => {
  assert.match(apiSource, /path === 'learning'/);
  assert.match(apiSource, /getLearningOverview\(/);
  assert.match(apiSource, /resourceType: 'learning'/);
  assert.match(apiSource, /authenticate\(req\)/);
  assert.doesNotMatch(learningSource, /password|service_key|SUPABASE_SERVICE_ROLE_KEY/i);
  assert.doesNotMatch(learningSource, /select=[^`]*\btext\b/);
  assert.doesNotMatch(learningSource, /select=[^`]*\btitle\b/);
});

test('the Learning screen exposes progress, voice and AI without transcripts', () => {
  assert.match(frontendSource, /function Learning\(/);
  assert.match(frontendSource, /api\(`learning\?days=\$\{days\}`\)/);
  assert.match(frontendSource, /Lessons completed/);
  assert.match(frontendSource, /Voice attempts/);
  assert.match(frontendSource, /AI conversations/);
  assert.match(frontendSource, /Transcripts, recordings and message bodies stay out/);
  assert.match(readme, /Phase 4/);
  assert.match(readme, /GET \/api\/learning/);
});

test('the learning service assembles stats and omits private content', async (t) => {
  process.env.SUPABASE_URL = 'https://supabase.test';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-key';
  const originalFetch = global.fetch;
  const learner = { id: 'u1', name: 'Ada', role: 'child', points: 50, streak: 3 };
  const requests = [];
  global.fetch = async (url) => {
    requests.push(String(url));
    const parsed = new URL(String(url));
    const table = parsed.pathname.split('/').pop();
    if (table === 'activity_events' && parsed.searchParams.get('select') === 'actor_id') {
      return new Response(JSON.stringify([{ actor_id: 'u1' }, { actor_id: 'u1' }, { actor_id: 'u2' }]), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (table === 'activity_events') {
      return new Response(JSON.stringify([{ id: 'e1', event_type: 'learning.lesson_completed', occurred_at: '2026-12-29T10:00:00.000Z' }]), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (table === 'profiles') {
      return new Response(JSON.stringify([learner]), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (table === 'progress' && parsed.searchParams.get('limit')) {
      return new Response(JSON.stringify([{ id: 'p1', user_id: 'u1', lesson_type: 'learn', lesson_id: 'stage-1', meta: { language: 'yo' }, completed_at: '2026-12-29T09:00:00.000Z' }]), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (table === 'voice_submissions' && parsed.searchParams.get('limit')) {
      return new Response(JSON.stringify([{ id: 'v1', user_id: 'u1', target_lang: 'yo', audio_score: 88, pitch_hz: 210, lesson_id: 'stage-1', created_at: '2026-12-29T09:10:00.000Z', text: 'private phrase' }]), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (table === 'ai_conversations' && parsed.searchParams.get('limit')) {
      return new Response(JSON.stringify([{ id: 'c1', user_id: 'u1', language_code: 'ig', updated_at: '2026-12-29T09:20:00.000Z', title: 'private title' }]), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (table === 'speech_xp_awards' && parsed.searchParams.get('select') === 'points') {
      return new Response(JSON.stringify([{ points: 10 }, { points: 20 }]), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    return new Response(JSON.stringify([]), { status: 200, headers: { 'Content-Type': 'application/json', 'Content-Range': '0-0/2' } });
  };
  t.after(() => { global.fetch = originalFetch; });

  const result = await getLearningOverview({ days: 7 });
  assert.equal(result.stats.lessonsCompleted, 2);
  assert.equal(result.stats.activeLearners, 2);
  assert.equal(result.stats.voiceAttempts, 2);
  assert.equal(result.stats.xpAwards, 2);
  assert.equal(result.stats.xpPoints, 30);
  assert.equal(result.stats.aiConversations, 2);
  assert.equal(result.recentProgress[0].lessonId, 'stage-1');
  assert.equal(result.recentVoice[0].score, 88);
  assert.equal(result.recentVoice[0].text, undefined);
  assert.equal(result.recentAi[0].title, undefined);
  assert.equal(result.recentAi[0].language, 'Igbo');
  assert.ok(requests.some((request) => request.includes('event_type=in.(learning.lesson_started')));
});
