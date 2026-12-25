import assert from 'node:assert/strict';
import test from 'node:test';
import { voiceProviderLabel, voiceProviderNote } from '../src/voiceClient.js';

test('the studio voice is named plainly', () => {
  assert.equal(voiceProviderLabel('plotweaver'), 'Idilewa studio voice');
  assert.equal(voiceProviderLabel('idilewa'), 'Idilewa backup voice');
  assert.equal(voiceProviderLabel('device'), 'this device\u2019s voice');
});

test('a backup reading of Yorùbá says it is approximate', () => {
  assert.match(voiceProviderNote('idilewa', 'yo'), /backup voice and its Yorùbá tones are approximate/);
  assert.match(voiceProviderNote('idilewa', 'yo-NG'), /approximate/);
  assert.match(voiceProviderNote('idilewa', 'en'), /backup voice\.$/);
  assert.equal(voiceProviderNote('plotweaver', 'yo'), '');
});

test('the device voice admits why it is reading', () => {
  assert.match(voiceProviderNote('device', 'yo'), /device is reading it because the studio voice is offline/);
  assert.equal(voiceProviderNote(''), '');
});
