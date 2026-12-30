import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import {
  aiVoiceSince,
  averageVoiceScore,
  getAiVoiceOverview,
  normalizeAiVoiceDays,
  personRef,
} from '../admin/server/aiVoice.js';

const apiSource = await readFile(new URL('../admin/api/[...path].js', import.meta.url), 'utf8');
const aiVoiceSource = await readFile(new URL('../admin/server/aiVoice.js', import.meta.url), 'utf8');
const frontendSource = await readFile(new URL('../admin/src/main.jsx', import.meta.url), 'utf8');
const readme = await readFile(new URL('../admin/README.md', import.meta.url), 'utf8');

test('AI and voice ranges are bounded and produce a UTC window', () => {
  assert.equal(normalizeAiVoiceDays(1), 1);
  assert.equal(normalizeAiVoiceDays('30'), 30);
  assert.equal(normalizeAiVoiceDays(90), 90);
  assert.equal(normalizeAiVoiceDays(2), 7);
  assert.equal(normalizeAiVoiceDays('junk'), 7);
  const now = new Date('2026-12-29T12:00:00.000Z');
  assert.equal(aiVoiceSince(7, now), '2026-12-22T12:00:00.000Z');
});

test('voice averages and people stay minimal', () => {
  assert.equal(averageVoiceScore([{ audio_score: 80 }, { audio_score: 90 }, { audio_score: null }]), 85);
  assert.equal(averageVoiceScore([]), null);
  assert.deepEqual(personRef({ id: 'u1', name: 'Ada', role: 'child', email: 'ada@example.com' }), { id: 'u1', name: 'Ada', role: 'child' });
  assert.equal(personRef(null), null);
});

test('the AI and voice API is read-only and audited', () => {
  assert.match(apiSource, /path === 'ai-voice'/);
  assert.match(apiSource, /getAiVoiceOverview\(/);
  assert.match(apiSource, /resourceType: 'ai_voice'/);
  assert.match(apiSource, /authenticate\(req\)/);
  assert.doesNotMatch(aiVoiceSource, /select=[^`]*\b(content|message|text|transcript|audio|email)\b/i);
  assert.doesNotMatch(aiVoiceSource, /select=[^`]*\b(content|body)\b/i);
});

test('the AI & Voice screen covers conversations, voice checks and knowledge', () => {
  assert.match(frontendSource, /function AiVoice\(/);
  assert.match(frontendSource, /api\(`ai-voice\?days=\$\{days\}`\)/);
  assert.match(frontendSource, /AI conversations/);
  assert.match(frontendSource, /Voice checks/);
  assert.match(frontendSource, /Language knowledge/);
  assert.match(frontendSource, /Message bodies, transcripts and recordings stay out/);
  assert.match(readme, /Phase 4 scope: AI & Voice/);
  assert.match(readme, /GET \/api\/ai-voice/);
});

test('the AI and voice service omits message and recording content', async (t) => {
  process.env.SUPABASE_URL = 'https://supabase.test';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-key';
  const originalFetch = global.fetch;
  const learner = { id: 'u1', name: 'Learner Ada', role: 'child', email: 'ada@example.com' };
  const requests = [];
  global.fetch = async (url) => {
    requests.push(String(url));
    const parsed = new URL(String(url));
    const table = parsed.pathname.split('/').pop();
    if (table === 'profiles' && parsed.searchParams.get('id')) {
      return new Response(JSON.stringify([learner]), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (table === 'voice_submissions' && parsed.searchParams.get('select') === 'audio_score') {
      return new Response(JSON.stringify([{ audio_score: 80 }, { audio_score: 90 }]), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (table === 'voice_submissions' && parsed.searchParams.get('limit')) {
      return new Response(JSON.stringify([{ id: 'v1', user_id: 'u1', target_lang: 'yo', audio_score: 88, pitch_hz: 210, lesson_id: 'stage-1', created_at: '2026-12-29T09:00:00.000Z', text: 'private phrase' }]), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (table === 'ai_conversations' && parsed.searchParams.get('limit')) {
      return new Response(JSON.stringify([{ id: 'c1', user_id: 'u1', language_code: 'ig', updated_at: '2026-12-29T09:10:00.000Z', title: 'private title' }]), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (table === 'speech_xp_awards' && parsed.searchParams.get('limit')) {
      return new Response(JSON.stringify([{ id: 'x1', user_id: 'u1', lesson_id: 'stage-1', language: 'yo', points: 12, overall: 88, awarded_at: '2026-12-29T09:20:00.000Z' }]), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (table === 'ai_language_knowledge' && parsed.searchParams.get('limit')) {
      return new Response(JSON.stringify([{ id: 'k1', language_code: 'yo', category: 'vocabulary', title: 'Greetings', review_status: 'pending', created_at: '2026-12-29T08:00:00.000Z', content: 'private content' }]), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (table === 'activity_events') {
      return new Response(JSON.stringify([{ id: 'e1', event_type: 'learning.voice_attempted', occurred_at: '2026-12-29T09:00:00.000Z' }]), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    return new Response(JSON.stringify([]), { status: 200, headers: { 'Content-Type': 'application/json', 'Content-Range': '0-0/2' } });
  };
  t.after(() => { global.fetch = originalFetch; });

  const result = await getAiVoiceOverview({ days: 7 });
  assert.equal(result.stats.aiConversations, 2);
  assert.equal(result.stats.aiMessages, 2);
  assert.equal(result.stats.voiceAttempts, 2);
  assert.equal(result.stats.averageVoiceScore, 85);
  assert.equal(result.stats.voiceSampled, false);
  assert.equal(result.stats.knowledgePending, 2);
  assert.equal(result.reviewQueue[0].title, 'Greetings');
  assert.equal(result.reviewQueue[0].content, undefined);
  assert.equal(result.recentAi[0].learner.name, 'Learner Ada');
  assert.equal(result.recentAi[0].title, undefined);
  assert.equal(result.recentVoice[0].score, 88);
  assert.equal(result.recentVoice[0].text, undefined);
  assert.equal(result.recentXp[0].points, 12);
  assert.equal(result.languages.find((row) => row.code === 'yo').count, 2);
  assert.ok(requests.some((request) => request.includes('voice_submissions') && !request.includes('text')));
});
