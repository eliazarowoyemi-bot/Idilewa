import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const page = await readFile(new URL('../educator-portal.html', import.meta.url), 'utf8');

function grab(name) {
  const start = page.indexOf(`function ${name}(`);
  assert.notEqual(start, -1, `${name} exists on the tutor page`);
  let depth = 0;
  for (let index = page.indexOf('{', start); index < page.length; index += 1) {
    if (page[index] === '{') depth += 1;
    else if (page[index] === '}') {
      depth -= 1;
      if (!depth) return page.slice(start, index + 1);
    }
  }
  throw new Error(`${name} never closes`);
}

const esc = page.split('\n').find((line) => line.startsWith('const esc='));
const roomId = page.split('\n').find((line) => line.startsWith('const ROOM_ID='));
assert.ok(esc && roomId, 'the page declares its escaping and room-id rule');

// The card renderer is the real one from the page; only the layout helpers are
// stubbed, because they wrap the same markup without changing which buttons it
// asks for.
const cardSandbox = new Function(`
  const esc = ${esc.replace('const esc=', '')};
  ${roomId.replace('const ROOM_ID=', 'const ROOM_ID = ')}
  const card = (title, body) => '<section>' + title + body + '</section>';
  const pill = (status) => '<span class="pill">' + status + '</span>';
  const actions = (html) => '<div class="actions">' + html + '</div>';
  const person = () => null;
  const btn = (label, action, id, cls) => '<button class="' + (cls || '') + '" data-action="' + action + '" data-id="' + id + '">' + label + '</button>';
  let lessonsSelecting = false;
  let lessonsSelected = new Set();
  const state = { bookings: [] };
  ${grab('bookingCard')}
  return bookingCard;
`);

const bookingCard = cardSandbox();

const lesson = (overrides = {}) => ({
  id: '3f8f3b5e-1c2d-4a5b-8c7d-9e0f1a2b3c4d',
  learnerName: 'Jboy',
  goal: 'Yorùbá intonation guidance',
  date: '2099-01-12',
  time: '16:00',
  zone: 'Europe/London',
  duration: 45,
  status: 'Confirmed',
  ...overrides,
});

test('a tutor can join a confirmed lesson long before it starts', () => {
  const markup = bookingCard(lesson());
  assert.match(markup, /data-action="start"/, 'the join button is on the card');
  assert.match(markup, />Join lesson</);
});

test('a lesson already in progress can still be joined', () => {
  assert.match(bookingCard(lesson({ status: 'In progress' })), />Join lesson</);
});

test('finished and cancelled lessons offer no room', () => {
  assert.doesNotMatch(bookingCard(lesson({ status: 'Completed' })), /data-action="start"/);
  assert.doesNotMatch(bookingCard(lesson({ status: 'Cancelled' })), /data-action="start"/);
});

test('the join click opens the lesson room and refuses a lesson without a room', () => {
  const handler = page.split('\n').find((line) => line.includes("if(a==='start'&&bk){"));
  assert.ok(handler, 'the page handles the join click');

  const run = (booking) => {
    const events = [];
    const fakeWindow = { location: { assign: (path) => events.push(path) } };
    new Function('a', 'bk', 'ROOM_ID', 'toast', 'window', 'encodeURIComponent', handler)('start', booking, /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i, (message) => events.push('toast:' + message), fakeWindow, encodeURIComponent);
    return events;
  };

  const roomIdValue = '3f8f3b5e-1c2d-4a5b-8c7d-9e0f1a2b3c4d';
  assert.deepEqual(run(lesson()), [`/lesson-room?room=${roomIdValue}`]);
  assert.deepEqual(run(lesson({ id: 'demo-1' })), ['toast:This lesson has no room yet.']);
});

test('the old five-minute entry rule is gone', () => {
  assert.doesNotMatch(page, /inWindow/);
  assert.doesNotMatch(page, /Lesson entry opens five minutes before/);
});
