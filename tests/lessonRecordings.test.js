import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import {
  consentStatus,
  isRoomMessage,
} from '../src/liveRoomSignaling.js';
import {
  bytesLabel,
  durationLabel,
  gridFor,
  pickMimeType,
  recorderSupported,
  tileBox,
} from '../src/lessonRecorder.js';
import {
  MAX_PART_BYTES,
  consentSatisfied,
  groupParts,
  partLabel,
  partMetadataPath,
  partPath,
  readPartName,
  retentionUntil,
} from '../src/server/lessonRecordings.js';

const TUTOR = '11111111-1111-4111-8111-111111111111';
const LEARNER = '22222222-2222-4222-8222-222222222222';
const GUARDIAN = '33333333-3333-4333-8333-333333333333';
const MEETING = '3f1c9b6e-7d2a-4c58-9b41-6a0d5f2e8c17';

test('recording parts are named and stored in a predictable place', () => {
  assert.equal(partLabel(1), 'part-01');
  assert.equal(partLabel(12), 'part-12');
  assert.equal(partPath(MEETING, 'abc', 3), `${MEETING}/abc/part-03.webm`);
  assert.equal(partMetadataPath(MEETING, 'abc', 3), `${MEETING}/abc/part-03.json`);
  assert.deepEqual(readPartName('part-07.webm'), { index: 7, kind: 'webm' });
  assert.deepEqual(readPartName('part-07.json'), { index: 7, kind: 'json' });
  assert.equal(readPartName('lesson.webm'), null);
  assert.equal(readPartName('.emptyFolderPlaceholder'), null);
});

test('recordings are kept for thirty days', () => {
  const start = Date.parse('2026-12-16T10:00:00.000Z');
  assert.equal(retentionUntil(start), '2027-01-15');
});

test('a recording needs the tutor and the learner side to agree', () => {
  const meeting = {
    educatorId: TUTOR,
    childId: LEARNER,
    childEmail: 'kemi@example.com',
    parentEmail: 'parent@example.com',
  };
  assert.equal(consentSatisfied([{ id: TUTOR }, { id: LEARNER }], meeting), true);
  assert.equal(consentSatisfied([{ id: TUTOR }], meeting), false);
  assert.equal(consentSatisfied([{ id: LEARNER }], meeting), false);
  assert.equal(consentSatisfied([], meeting), false);
  assert.equal(consentSatisfied(null, meeting), false);
  assert.equal(
    consentSatisfied([{ id: TUTOR }, { id: GUARDIAN, email: 'parent@example.com' }], meeting),
    true,
    'a guardian can stand in for the learner',
  );
  assert.equal(
    consentSatisfied([{ id: TUTOR }, { id: GUARDIAN, email: 'someone@example.com' }], meeting),
    false,
  );
});

test('stored parts are grouped in order and skip placeholders', () => {
  const parts = groupParts([
    { name: 'part-02.webm', metadata: { size: 2048 } },
    { name: 'part-01.webm', metadata: { size: 1024 } },
    { name: 'part-01.json', metadata: { size: 300 } },
    { name: 'part-03.json', metadata: { size: 300 } },
    { name: '.emptyFolderPlaceholder', metadata: { size: 0 } },
  ]);
  assert.deepEqual(parts, [
    { index: 1, fileName: 'part-01.webm', sizeBytes: 1024 },
    { index: 2, fileName: 'part-02.webm', sizeBytes: 2048 },
  ]);
  assert.equal(groupParts([]).length, 0);
  assert.ok(MAX_PART_BYTES <= 50 * 1024 * 1024, 'each part stays under the storage limit');
});

test('the recorder picks the first codec the browser supports', () => {
  assert.equal(pickMimeType(() => true), 'video/webm;codecs=vp8,opus');
  assert.equal(pickMimeType((type) => type === 'video/webm'), 'video/webm');
  assert.equal(pickMimeType(() => false), '');
});

test('the recording canvas keeps a sensible gallery layout', () => {
  assert.deepEqual(gridFor(1), { columns: 1, rows: 1 });
  assert.deepEqual(gridFor(2), { columns: 2, rows: 1 });
  assert.deepEqual(gridFor(3), { columns: 2, rows: 2 });
  assert.deepEqual(gridFor(6), { columns: 3, rows: 2 });
  assert.deepEqual(gridFor(40), { columns: 3, rows: 3 });

  const box = tileBox(0, 2, 1280, 720);
  assert.ok(box.x >= 0 && box.y >= 0);
  assert.ok(box.x + box.width <= 1280);
  assert.ok(box.y + box.height <= 720);
  const second = tileBox(1, 2, 1280, 720);
  assert.ok(second.x > box.x, 'the second tile sits beside the first');
});

test('recording sizes and durations read like a person wrote them', () => {
  assert.equal(bytesLabel(900), '900 B');
  assert.equal(bytesLabel(2048), '2 KB');
  assert.equal(bytesLabel(5 * 1024 * 1024), '5.0 MB');
  assert.equal(durationLabel(0), '0:00');
  assert.equal(durationLabel(75), '1:15');
  assert.equal(durationLabel(-4), '0:00');
});

test('recording is only offered where MediaRecorder exists', () => {
  assert.equal(recorderSupported({}), false);
  assert.equal(
    recorderSupported({
      MediaRecorder: { isTypeSupported: () => true },
      HTMLCanvasElement: function HTMLCanvasElement() {},
    }),
    true,
  );
});

test('consent is only ready when everyone agrees and is signed in', () => {
  const ready = consentStatus(
    [
      { peerId: 'a', agree: true, userId: TUTOR },
      { peerId: 'b', agree: true, userId: LEARNER },
    ],
    ['a', 'b'],
  );
  assert.equal(ready.ready, true);
  assert.deepEqual(ready.waiting, []);

  const waiting = consentStatus([{ peerId: 'a', agree: true, userId: TUTOR }], ['a', 'b']);
  assert.equal(waiting.ready, false);
  assert.deepEqual(waiting.waiting, ['b']);

  const refused = consentStatus(
    [
      { peerId: 'a', agree: true, userId: TUTOR },
      { peerId: 'b', agree: false, userId: '' },
    ],
    ['a', 'b'],
  );
  assert.equal(refused.ready, false);
  assert.deepEqual(refused.refused, ['b']);

  const unsigned = consentStatus(
    [
      { peerId: 'a', agree: true, userId: TUTOR },
      { peerId: 'b', agree: true, userId: '' },
    ],
    ['a', 'b'],
  );
  assert.equal(unsigned.ready, false);
  assert.deepEqual(unsigned.unsigned, ['b']);
  assert.equal(consentStatus([], []).ready, false);
});

test('recording signals survive the room message filter', () => {
  assert.equal(isRoomMessage({ type: 'record-ask', askId: 'ask-1' }), true);
  assert.equal(isRoomMessage({ type: 'record-ask', askId: '' }), false);
  assert.equal(isRoomMessage({ type: 'record-vote', askId: 'ask-1', agree: true, userId: TUTOR }), true);
  assert.equal(isRoomMessage({ type: 'record-vote', askId: 'ask-1', agree: 'yes', userId: TUTOR }), false);
  assert.equal(isRoomMessage({ type: 'record-start' }), true);
  assert.equal(isRoomMessage({ type: 'record-stop' }), true);
  assert.equal(isRoomMessage({ type: 'record-hack' }), false);
});

test('the room asks before it records and stops when someone new joins', async () => {
  const source = await readFile(new URL('../src/lessonRoom.js', import.meta.url), 'utf8');
  assert.match(source, /function askToRecord\(/);
  assert.match(source, /function maybeStartRecording\(/);
  assert.match(source, /consentStatus\(state\.record\.votes, peerIdsInRoom\(\)\)/);
  assert.match(source, /function voteRecording\(agree\)/);
  assert.match(source, /I agree/);
  assert.match(source, /No, not now/);
  assert.match(source, /Someone joined, so recording stopped/);
  assert.match(source, /function stopRecording\(/);
  assert.match(source, /uploadToSignedUrl\(created\.path, created\.token/);
  assert.match(source, /\/api\/lesson-recordings/);
  assert.match(source, /deleted after \$\{RETENTION_DAYS\} days/);
  assert.match(source, /data-room-action="record"/);
  assert.match(source, /room-rec/);
});

test('the recordings page is private and stays on idilewa.com', async () => {
  const html = await readFile(new URL('../lesson-recordings.html', import.meta.url), 'utf8');
  assert.match(html, /<title>Lesson recordings · Idilewa<\/title>/);
  assert.match(html, /src\/lessonRecordings\.js/);
  assert.deepEqual(html.match(/href="https?:\/\/[^"]+"/g) || [], []);

  const source = await readFile(new URL('../src/lessonRecordings.js', import.meta.url), 'utf8');
  assert.match(source, /\/api\/lesson-recordings\?meeting=/);
  assert.match(source, /Sign in to watch this lesson/);
  assert.match(source, /No recordings for this lesson yet/);
  assert.match(source, /Everyone in the lesson agreed/);
});

test('the recordings endpoint checks the lesson and the agreement', async () => {
  const source = await readFile(new URL('../src/server/lessonRecordings.js', import.meta.url), 'utf8');
  assert.match(source, /requireAuthenticatedProfile\(req, RECORDING_ROLES\)/);
  assert.match(source, /Only the tutor and learner in this lesson can record it/);
  assert.match(source, /Everyone in the lesson has to agree before recording starts/);
  assert.match(source, /createSignedUploadUrl\(path\)/);
  assert.match(source, /retentionUntil\(\)/);

  const api = await readFile(new URL('../api/lesson-recordings.js', import.meta.url), 'utf8');
  assert.match(api, /lessonRecordingsHandler/);
});
