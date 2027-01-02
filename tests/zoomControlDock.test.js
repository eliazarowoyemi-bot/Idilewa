import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import {
  DEFAULT_PERMISSIONS,
  MAX_CHAT_LENGTH,
  MAX_MESSAGES,
  MORE_ITEMS,
  PERMISSION_KEYS,
  REACTIONS,
  ROOM_EVENT_KINDS,
  appendMessage,
  chatLine,
  clockLabel,
  controlAllowed,
  dockControls,
  handCount,
  hostTools,
  initialsFor,
  mobileControls,
  moreItems,
  nextPanel,
  normalisePermissions,
  noticeFor,
  participantRows,
  parseRoomEvent,
  permissionsAllOff,
  roomEvent,
  roomRole,
  setPermission,
  turnAllOff,
  unreadLabel,
} from '../src/zoomControlDock.js';
import { dockMarkup, escapeHtml, moreSheetMarkup, panelMarkup } from '../src/zoomDockUi.js';

const host = { isHost: true };
const learner = { isHost: false };
const observer = { observer: true };

function labelsIn(markup) {
  return [...markup.matchAll(/class="zrd__label">([^<]+)</g)].map((match) => match[1]);
}

test('the tutor bar carries every control the reference room shows', () => {
  assert.deepEqual(dockControls(host).map((control) => control.id), [
    'audio', 'video', 'breakout', 'participants', 'chat', 'react',
    'share', 'hostTools', 'record', 'more', 'end',
  ]);
});

test('a child keeps five controls and gains Share only when the tutor asks', () => {
  // The child's room is deliberately smaller than the tutor's: Mute, Stop video,
  // Chat, More and Leave, and Share only while a request is open.
  assert.deepEqual(dockControls(learner).map((control) => control.id), [
    'audio', 'video', 'chat', 'more', 'end',
  ]);
  assert.deepEqual(dockControls({ ...learner, shareRequested: true }).map((control) => control.id), [
    'audio', 'video', 'chat', 'share', 'more', 'end',
  ]);
  const ids = dockControls(learner).map((control) => control.id);
  for (const id of ['breakout', 'participants', 'react', 'hostTools', 'record']) {
    assert.equal(ids.includes(id), false, `a child never gets ${id}`);
  }
});

test('an observer watches: no camera, microphone, share or record', () => {
  assert.deepEqual(dockControls(observer).map((control) => control.id), [
    'participants', 'chat', 'react', 'more', 'end',
  ]);
  assert.equal(roomRole({ observer: true }), 'observer');
  assert.equal(roomRole({ isHost: true }), 'host');
  assert.equal(roomRole({}), 'learner');
});

test('the phone bar is the five controls a thumb can reach', () => {
  assert.deepEqual(mobileControls(host).map((control) => control.id), ['audio', 'video', 'chat', 'more', 'end']);
  assert.deepEqual(mobileControls(learner).map((control) => control.id), ['audio', 'video', 'chat', 'more', 'end']);
  assert.deepEqual(mobileControls(observer).map((control) => control.id), ['chat', 'more', 'end']);
});

test('the bar names the subject on a desktop and the state on a phone', () => {
  const markup = dockMarkup({ role: 'learner', permissions: DEFAULT_PERMISSIONS });
  assert.match(markup, /data-dock-id="more"[\s\S]*More/, 'the More button is on the bar');
  assert.deepEqual(labelsIn(markup), ['Audio', 'Video', 'Chat', 'More', 'End']);
  const requested = dockMarkup({
    role: 'learner',
    permissions: DEFAULT_PERMISSIONS,
    shareRequest: { status: 'asked' },
  });
  assert.deepEqual(labelsIn(requested), ['Audio', 'Video', 'Chat', 'Share', 'More', 'End'], 'the request adds Share');
  // The phone labels ride beside them and CSS shows one set at a time.
  assert.match(markup, /class="zrd__label zrd__label--mobile">Mute</);
  assert.match(markup, /class="zrd__label zrd__label--mobile">Stop video</);
  assert.match(markup, /class="zrd__label zrd__label--mobile">Leave</);

  const muted = dockMarkup({ role: 'learner', muted: true, permissions: DEFAULT_PERMISSIONS });
  assert.match(muted, /class="zrd__label zrd__label--mobile">Unmute</);
  const stopped = dockMarkup({ role: 'learner', videoOn: false, permissions: DEFAULT_PERMISSIONS });
  assert.match(stopped, /class="zrd__label zrd__label--mobile">Start video</);
});

test('the phone-only slots are the ones a phone keeps', () => {
  const markup = dockMarkup({ role: 'host', permissions: DEFAULT_PERMISSIONS });
  const mobile = [...markup.matchAll(/class="zrd__slot[^"]*"( data-mobile="true")?/g)]
    .filter((match) => match[1])
    .length;
  assert.equal(mobile, 5, 'five slots survive the phone breakpoint');
});

test('the More sheet lists every action the reference room puts behind it', () => {
  assert.deepEqual(moreItems(host).map((item) => item.id), [
    'raiseHand', 'participants', 'share', 'requestShare', 'record', 'captions', 'notes', 'whiteboard',
    'polls', 'docs', 'apps', 'livestream', 'audioOut', 'customise', 'reset', 'browserRoom', 'info', 'settings',
  ]);
  // A child gets a raised hand and the meeting number, and nothing that could
  // record, poll, broadcast or open an app.
  assert.deepEqual(moreItems(learner).map((item) => item.id), ['raiseHand', 'info']);
  // The browser room is the tutor's way to reach a child whose device cannot
  // run the meeting, so a child never sees it.
  assert.equal(moreItems(learner).map((item) => item.id).includes('browserRoom'), false);
  for (const id of ['polls', 'record', 'livestream', 'apps', 'settings', 'share', 'docs', 'whiteboard']) {
    assert.equal(moreItems(learner).map((item) => item.id).includes(id), false, `a child never gets ${id}`);
  }
  const observerIds = moreItems(observer).map((item) => item.id);
  assert.equal(observerIds.includes('raiseHand'), false, 'an observer does not speak in the lesson');
  assert.ok(observerIds.includes('captions'));
});

test('a child never records, whatever the permission panel says', () => {
  const withRecording = { ...DEFAULT_PERMISSIONS, recording: true };
  assert.equal(controlAllowed({ id: 'record', role: 'learner', permissions: withRecording }), false);
  assert.equal(controlAllowed({ id: 'record', role: 'host', permissions: DEFAULT_PERMISSIONS }), true);
  assert.equal(controlAllowed({ id: 'chat', role: 'learner', permissions: { ...DEFAULT_PERMISSIONS, chat: false } }), false);
});

test('every action the room cannot run answers with a sentence, not silence', () => {
  const generic = noticeFor('not-a-control');
  for (const item of MORE_ITEMS.filter((entry) => entry.kind === 'explain')) {
    const text = noticeFor(item.id);
    assert.notEqual(text, generic, `${item.id} needs its own sentence`);
    assert.ok(text.length > 40, `${item.id} explains itself properly`);
    assert.match(text, /\.$/, `${item.id} reads as a sentence`);
  }
  for (const id of ['breakout', 'waitingRoom', 'lockMeeting', 'advanced', 'recordUnavailable', 'share', 'audio', 'video', 'permission', 'native']) {
    assert.notEqual(noticeFor(id), generic, `${id} has its own answer`);
  }
});

test('the host panel carries the meeting rows and the nine permissions', () => {
  const sections = hostTools({ permissions: DEFAULT_PERMISSIONS });
  assert.deepEqual(sections.map((section) => section.id), ['meeting', 'permissions']);
  assert.deepEqual(sections[0].rows.map((row) => row.id), ['waitingRoom', 'lockMeeting', 'advanced']);
  assert.deepEqual(sections[1].rows.map((row) => row.id), PERMISSION_KEYS);
  assert.equal(PERMISSION_KEYS.length, 9);
  // A child may not record a lesson; every other seat is open at the start.
  assert.equal(DEFAULT_PERMISSIONS.recording, false);
  for (const key of PERMISSION_KEYS.filter((id) => id !== 'recording')) {
    assert.equal(DEFAULT_PERMISSIONS[key], true, `${key} starts open`);
  }
});

test('the nine switches are one object, and each one gates a real control', () => {
  const chatOff = setPermission(DEFAULT_PERMISSIONS, 'chat', false);
  assert.equal(controlAllowed({ id: 'chat', role: 'learner', permissions: chatOff }), false);
  assert.equal(controlAllowed({ id: 'chat', role: 'host', permissions: chatOff }), true, 'the tutor keeps their own controls');
  assert.equal(controlAllowed({ id: 'chat', role: 'observer', permissions: chatOff }), true);

  assert.equal(controlAllowed({ id: 'audio', role: 'learner', permissions: setPermission(DEFAULT_PERMISSIONS, 'unmuteSelf', false) }), false);
  assert.equal(controlAllowed({ id: 'video', role: 'learner', permissions: setPermission(DEFAULT_PERMISSIONS, 'startVideo', false) }), false);
  assert.equal(controlAllowed({ id: 'share', role: 'learner', permissions: setPermission(DEFAULT_PERMISSIONS, 'share', false) }), false);
  assert.equal(controlAllowed({ id: 'record', role: 'learner', permissions: DEFAULT_PERMISSIONS }), false, 'recording starts closed');

  const allOff = turnAllOff(DEFAULT_PERMISSIONS);
  assert.equal(permissionsAllOff(allOff), true);
  assert.equal(PERMISSION_KEYS.every((key) => allOff[key] === false), true);
  assert.equal(permissionsAllOff(DEFAULT_PERMISSIONS), false);

  const sanitised = normalisePermissions({ chat: 1, rogue: false, share: false });
  assert.equal(sanitised.chat, true, 'only a real boolean switches a permission');
  assert.equal(sanitised.share, false);
  assert.equal('rogue' in sanitised, false);
});

test('the room messages are typed, trimmed and capped', () => {
  const chat = roomEvent('chat', { from: '  Adé  ', text: '  Ẹ káàárọ̀  ' });
  assert.equal(chat.from, 'Adé');
  assert.equal(chat.text, 'Ẹ káàárọ̀');
  assert.equal(chat.kind, 'chat');
  assert.equal(roomEvent('chat', { text: '   ' }), null, 'an empty line is not sent');
  assert.equal(roomEvent('nonsense', {}), null);
  assert.equal(roomEvent('chat', { text: 'a'.repeat(900) }).text.length, MAX_CHAT_LENGTH);
  assert.equal(roomEvent('chat', { from: 'n'.repeat(90), text: 'hi' }).from.length, 40);

  assert.equal(roomEvent('reaction', { reaction: 'clap' }).reaction, 'clap');
  assert.equal(roomEvent('reaction', { reaction: 'fireworks' }), null, 'only the six reactions travel');
  assert.equal(REACTIONS.length, 6);

  assert.equal(roomEvent('hand', { raised: 'yes' }).raised, false, 'only a real boolean raises a hand');
  assert.equal(roomEvent('hand', { raised: true }).raised, true);
  assert.equal(roomEvent('mute-all', {}).muted, true);
  assert.equal(roomEvent('lower-hands', {}).kind, 'lower-hands');
  assert.deepEqual(ROOM_EVENT_KINDS.slice().sort(), [
    'chat', 'end-all', 'hand', 'lower-hands', 'mute-all', 'mute-child', 'permissions',
    'reaction', 'remove-child', 'share-request', 'share-response', 'share-stop', 'video-child',
  ]);
  assert.equal(roomEvent('share-request', { from: 'Tutor', target: 'Adé' }).target, 'Adé');
  assert.equal(roomEvent('share-response', { allowed: 'yes' }).allowed, false, 'only a real boolean allows');
  assert.equal(roomEvent('share-response', { allowed: true, sharing: true }).sharing, true);
  assert.equal(roomEvent('mute-child', {}).muted, true);
  assert.equal(roomEvent('video-child', { videoOn: false }).videoOn, false);
});

test('a message the room did not write never reaches the screen', () => {
  assert.equal(parseRoomEvent(null), null);
  assert.equal(parseRoomEvent('chat'), null);
  assert.equal(parseRoomEvent({ kind: 'nope', text: 'hi' }), null);
  assert.equal(parseRoomEvent({ kind: 'chat', text: '' }), null);

  const parsed = parseRoomEvent({ kind: 'chat', from: 'Bola', text: 'Hello', script: '<script>' });
  assert.deepEqual(Object.keys(parsed).sort(), ['at', 'from', 'id', 'kind', 'text']);
  assert.equal(escapeHtml('<script>alert(1)</script>'), '&lt;script&gt;alert(1)&lt;/script&gt;');

  const permissions = parseRoomEvent({ kind: 'permissions', permissions: { chat: false, rogue: true } }).permissions;
  assert.equal(permissions.chat, false);
  assert.equal('rogue' in permissions, false);
  assert.equal(permissions.share, true, 'a missing switch keeps its default');
});

test('the chat keeps the newest lines and stops at the cap', () => {
  let messages = [];
  for (let index = 0; index < MAX_MESSAGES + 12; index += 1) {
    messages = appendMessage(messages, chatLine({ from: 'Bola', text: `line ${index}` }));
  }
  assert.equal(messages.length, MAX_MESSAGES);
  assert.equal(messages[messages.length - 1].text, `line ${MAX_MESSAGES + 11}`);
  assert.equal(messages[0].text, 'line 12');
  assert.equal(appendMessage(messages, chatLine({ text: '' })).length, MAX_MESSAGES, 'nothing appended for an empty line');
  assert.equal(chatLine({ from: 'adé', text: 'hi' }, { selfName: 'Adé' }).mine, true, 'a folded name still matches');
});

test('a raised hand floats to the top of the people list', () => {
  const roster = [
    { id: 'a1', name: 'Adé' },
    { id: 'b2', name: 'Bola', role: 'host' },
    { id: 'c3', name: 'Chi' },
  ];
  const rows = participantRows({ roster, selfId: 'a1', hands: new Map([['chi', true]]) });
  assert.deepEqual(rows.map((row) => row.name), ['Chi', 'Bola', 'Adé']);
  assert.equal(rows[2].self, true);
  assert.equal(rows[0].hand, true);
  assert.equal(handCount(new Map([['chi', true], ['ade', false]])), 1);
  // A duplicate or nameless presence entry cannot invent a person.
  const clean = participantRows({ roster: [{ id: 'a1', name: 'Adé' }, { id: 'a1', name: 'Adé' }, { id: 'x', name: '' }] });
  assert.equal(clean.length, 1);
});

test('a name and a clock are readable, never raw', () => {
  assert.equal(initialsFor('Adé Ọlá'), 'AỌ');
  assert.equal(initialsFor(''), '·');
  assert.match(clockLabel(Date.now()), /^\d{1,2}:\d{2}/);
  assert.equal(unreadLabel(0), '');
  assert.equal(unreadLabel(4), '4');
  assert.equal(unreadLabel(14), '9+');
  assert.equal(nextPanel('', 'chat'), 'chat');
  assert.equal(nextPanel('chat', 'chat'), '', 'the same button puts the panel away');
  assert.equal(nextPanel('chat', 'more'), 'more', 'one panel at a time');
});

test('the panels render real room data and escape it', () => {
  const participants = panelMarkup({
    panel: 'participants',
    role: 'host',
    permissions: DEFAULT_PERMISSIONS,
    rosterRows: participantRows({ roster: [{ id: 'a1', name: '<b>Adé</b>' }], selfId: 'a1' }),
  });
  assert.match(participants, /Participants/);
  assert.match(participants, /&lt;b&gt;Adé&lt;\/b&gt;/);
  assert.match(participants, /Mute all/);

  const chat = panelMarkup({ panel: 'chat', role: 'learner', permissions: DEFAULT_PERMISSIONS, messages: [] });
  assert.match(chat, /data-dock-form="chat"/);
  assert.match(chat, /maxlength="500"/);

  const tools = panelMarkup({ panel: 'hostTools', role: 'host', permissions: DEFAULT_PERMISSIONS });
  assert.equal((tools.match(/role="switch"/g) || []).length, 9);
  assert.match(tools, /Turn all off/);
  assert.match(tools, /aria-checked="false"/, 'recording starts off');

  const info = panelMarkup({ panel: 'info', role: 'host', session: { meetingNumber: '81234567890' }, topic: 'Greetings' });
  assert.match(info, /81234567890/);
  assert.match(info, /Greetings/);

  const sheet = moreSheetMarkup({ panel: 'more', role: 'learner', permissions: DEFAULT_PERMISSIONS });
  assert.match(sheet, /Raise hand/);
  assert.match(sheet, /data-reaction="clap"/);
  assert.equal(panelMarkup({ panel: '', role: 'learner' }), '');
});

test('a permission turned off shows on the learner bar as blocked', () => {
  const blocked = setPermission(DEFAULT_PERMISSIONS, 'chat', false);
  const markup = dockMarkup({ role: 'learner', permissions: blocked });
  assert.match(markup, /class="zrd__slot is-blocked" data-mobile="true">\s*<button[^>]*data-dock-id="chat"/);
});

test('the dock is a 44px control surface with one visible focus ring', async () => {
  const css = await readFile(new URL('../styles/zoomControlDock.css', import.meta.url), 'utf8');
  assert.match(css, /\.zrd__btn \{[\s\S]*?min-height: 56px;/, 'the bar buttons are full tap targets');
  assert.match(css, /\.zrd__round \{[\s\S]*?width: 44px;[\s\S]*?height: 44px;/, 'the round controls are 44px');
  assert.match(css, /\.zrd-react__btn \{[\s\S]*?min-height: 48px;/);
  assert.match(css, /\.zrd-sheet__item \{[\s\S]*?min-height: 84px;/);
  assert.match(css, /:focus-visible/);
  assert.match(css, /\.zrd-compose input \{[\s\S]*?font-size: 16px;/, 'iOS never zooms on the chat field');
  assert.doesNotMatch(css, /text-transform/, 'casing is written into the copy');
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
});

test('no dock keyframe animates a layout or paint property', async () => {
  const css = await readFile(new URL('../styles/zoomControlDock.css', import.meta.url), 'utf8');
  const blocks = css.match(/@keyframes[^{]+\{(?:[^{}]*\{[^}]*\})*[^}]*\}/g) || [];
  assert.ok(blocks.length >= 4, 'the dock defines its own keyframes');
  for (const block of blocks) {
    const name = block.slice(0, 50).split('{')[0].trim();
    for (const property of ['width', 'height', 'top', 'left', 'right', 'bottom', 'margin', 'padding', 'box-shadow', 'filter']) {
      assert.doesNotMatch(block, new RegExp(`(^|[{;\\s])${property}\\s*:`, 'm'), `${name} must not animate ${property}`);
    }
  }
});

test('the phone keeps five slots and drops the rest', async () => {
  const css = await readFile(new URL('../styles/zoomControlDock.css', import.meta.url), 'utf8');
  assert.match(css, /@media \(max-width: 759px\)[\s\S]*?\.zrd__slot:not\(\[data-mobile\]\) \{\s*display: none;/);
  assert.match(css, /@media \(max-width: 759px\)[\s\S]*?\.zrd-panel \{[^}]*max-height: 82dvh/);
  assert.match(css, /env\(safe-area-inset-bottom, 0px\)/);
});

test('Zoom keeps its footer in the document and the dock paints over it', async () => {
  const css = await readFile(new URL('../styles/zoomControlDock.css', import.meta.url), 'utf8');
  assert.match(css, /body\[data-zoom-dock="on"\] #zmmtg-root \[class\*="footer-button"\] \{\s*opacity: 0;/);
  assert.match(css, /body\[data-zoom-dock-fallback="on"\][\s\S]*?opacity: 1;/, 'a renamed footer comes back');
  const module = await readFile(new URL('../src/zoomMeetingRoom.js', import.meta.url), 'utf8');
  assert.match(module, /document\.body\.dataset\.zoomDock = 'on'/, 'the footer only steps back once the dock is up');
  assert.match(module, /restoreZoomFooter\(\);/, 'a missed native control brings the footer back instead of failing silently');
  // The selectors moved beside the SDK build they target, so a renamed class is
  // still found by its label from there.
  const selectors = await readFile(new URL('../src/zoomRoom.js', import.meta.url), 'utf8');
  assert.match(selectors, /button\[aria-label\*="video" i\]/, 'a renamed class is still found by its label');
  assert.match(module, /mountDock\(\);/, 'the dock is mounted on the join success path');
  assert.match(module, /import '\.\.\/styles\/zoomControlDock\.css'/, 'the stylesheet travels with the room');
});

test('every toolbar control has one handler in the room', async () => {
  const module = await readFile(new URL('../src/zoomMeetingRoom.js', import.meta.url), 'utf8');
  for (const control of dockControls(host)) {
    assert.match(
      module,
      new RegExp(`case '${control.id}'|id === '${control.id}'|'${control.id}',`),
      `${control.id} needs a path through pressControl or pressMore`,
    );
  }
  assert.match(module, /ZoomMtg\?\.mute\(\{ mute: dock\.muted \}\)/, 'audio is the SDK mute call');
  assert.match(module, /pressNative\('video'\)/, 'video presses the SDK control');
  assert.match(module, /pressNative\('share'\)/);
  assert.match(module, /muteAll\?\.\(\{ muteAll: true, mute: true \}\)/);
  assert.match(module, /openRoomChannel\(\{/, 'the room channel carries hands, reactions and permissions');
  assert.doesNotMatch(module, /ZOOM_MEETING_SDK_SECRET|service_role/, 'no secret reaches the browser');
});
