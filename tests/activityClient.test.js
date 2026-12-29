import assert from 'node:assert/strict';
import test from 'node:test';
import { sendActivityEvent } from '../src/supabaseClient.js';

test('the browser sends one authenticated activity beacon without blocking the caller', async () => {
  const previousFetch = globalThis.fetch;
  let request = null;
  globalThis.fetch = async (input, init = {}) => {
    request = { url: String(input), init, body: JSON.parse(init.body || '{}') };
    return new Response(JSON.stringify({ recorded: true }), {
      status: 202,
      headers: { 'Content-Type': 'application/json' },
    });
  };
  try {
    const recorded = await sendActivityEvent(
      'learning.lesson_completed',
      { lessonId: 'yoruba-greetings', level: 'beginner', dedupeKey: 'lesson:one' },
      'test-access-token',
    );
    assert.equal(recorded, true);
    assert.equal(request.url, '/api/dashboard/activity');
    assert.equal(request.init.method, 'POST');
    assert.equal(request.init.headers.Authorization, 'Bearer test-access-token');
    assert.equal(request.body.eventType, 'learning.lesson_completed');
    assert.equal(request.body.dedupeKey, 'lesson:one');
    assert.equal(request.body.metadata.lessonId, 'yoruba-greetings');
  } finally {
    globalThis.fetch = previousFetch;
  }
});

test('a failed beacon returns false instead of throwing into a lesson', async () => {
  const previousFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    throw new Error('network unavailable');
  };
  try {
    const recorded = await sendActivityEvent('auth.signout', {}, 'test-access-token');
    assert.equal(recorded, false);
  } finally {
    globalThis.fetch = previousFetch;
  }
});
