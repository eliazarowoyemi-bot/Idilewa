import assert from 'node:assert/strict';
import test from 'node:test';
import { createZoomMeeting } from '../src/server/zoom.js';

test('Zoom OAuth token is shared across meeting creation and meeting credentials stay server-side', async () => {
  const originalFetch = globalThis.fetch;
  const requests = [];
  let meetingNumber = 0;
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(String(input));
    requests.push({ url, init });
    if (url.hostname === 'zoom.us') {
      return new Response(JSON.stringify({
        access_token: 'test-zoom-access-token',
        expires_in: 3_600,
      }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    meetingNumber += 1;
    return new Response(JSON.stringify({
      id: 987_000 + meetingNumber,
      join_url: `https://zoom.us/j/${987_000 + meetingNumber}`,
      start_url: `https://zoom.us/s/${987_000 + meetingNumber}`,
      password: `pass-${meetingNumber}`,
    }), {
      status: 201,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  try {
    const meetings = await Promise.all([
      createZoomMeeting({ startAt: '2026-12-12T13:00:00.000Z', agenda: 'Greetings and tones' }),
      createZoomMeeting({ startAt: '2026-12-13T13:00:00.000Z' }),
    ]);

    assert.equal(requests.filter(({ url }) => url.hostname === 'zoom.us').length, 1);
    assert.equal(requests.filter(({ url }) => url.hostname === 'api.zoom.us').length, 2);
    assert.deepEqual(meetings[0], {
      id: '987001',
      join_url: 'https://zoom.us/j/987001',
      start_url: 'https://zoom.us/s/987001',
      password: 'pass-1',
    });
    const oauth = requests.find(({ url }) => url.hostname === 'zoom.us');
    assert.equal(oauth.url.searchParams.get('grant_type'), 'account_credentials');
    assert.equal(oauth.url.searchParams.get('account_id'), 'test-zoom-account-id');
    assert.equal(oauth.init.headers.Authorization, `Basic ${Buffer.from('test-zoom-client-id:test-zoom-client-secret').toString('base64')}`);

    const meetingRequest = requests.find(({ url }) => url.hostname === 'api.zoom.us');
    const meetingBody = JSON.parse(meetingRequest.init.body);
    assert.equal(meetingRequest.init.headers.Authorization, 'Bearer test-zoom-access-token');
    assert.equal(meetingBody.type, 2);
    assert.equal(meetingBody.start_time, '2026-12-12T14:00:00');
    assert.equal(meetingBody.duration, 60);
    assert.equal(meetingBody.timezone, 'Africa/Lagos');
    assert.equal(meetingBody.agenda, 'Greetings and tones');
    assert.equal('agenda' in JSON.parse(requests.filter(({ url }) => url.hostname === 'api.zoom.us')[1].init.body), false);
    assert.equal(JSON.stringify(meetingBody).includes('test-zoom-access-token'), false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
