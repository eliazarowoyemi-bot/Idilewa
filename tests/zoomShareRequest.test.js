import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EMPTY_SHARE_REQUEST,
  SHARE_REQUEST_STATUS,
  childIsSharing,
  shareRequestCopy,
  shareRequestOpen,
  shareRequestReducer,
} from '../src/zoomShareRequest.js';
import { dockMarkup } from '../src/zoomDockUi.js';
import { DEFAULT_PERMISSIONS } from '../src/zoomControlDock.js';

test('the share request walks the tutor and the child through one path', () => {
  let state = { ...EMPTY_SHARE_REQUEST };
  assert.equal(shareRequestOpen(state), false, 'nothing is open until the tutor asks');

  state = shareRequestReducer(state, { type: 'request', tutorName: 'Mrs Bello' });
  assert.equal(state.status, SHARE_REQUEST_STATUS.asked);
  assert.equal(state.tutorName, 'Mrs Bello');
  assert.equal(shareRequestOpen(state), true, 'the child may answer');

  state = shareRequestReducer(state, { type: 'allow', childName: 'Adé' });
  assert.equal(state.status, SHARE_REQUEST_STATUS.sharing);
  assert.equal(childIsSharing(state), true);

  state = shareRequestReducer(state, { type: 'stop' });
  assert.equal(state.status, SHARE_REQUEST_STATUS.idle);
  assert.equal(childIsSharing(state), false);
  assert.equal(state.childName, '', 'a stop clears the names it borrowed');
});

test('a decline is a real answer, not a dead end', () => {
  const asked = shareRequestReducer(EMPTY_SHARE_REQUEST, { type: 'request', tutorName: 'Mrs Bello' });
  const declined = shareRequestReducer(asked, { type: 'decline', childName: 'Adé' });
  assert.equal(declined.status, SHARE_REQUEST_STATUS.declined);
  assert.equal(childIsSharing(declined), false);
  // The tutor can ask again: the machine is not stuck on a no.
  const again = shareRequestReducer(declined, { type: 'request', tutorName: 'Mrs Bello' });
  assert.equal(again.status, SHARE_REQUEST_STATUS.asked);
});

test('an unknown action never invents a status', () => {
  const asked = shareRequestReducer(EMPTY_SHARE_REQUEST, { type: 'request' });
  assert.deepEqual(shareRequestReducer(asked, { type: 'launch' }), asked);
  assert.equal(shareRequestReducer(asked, {}).status, SHARE_REQUEST_STATUS.asked);
  assert.equal(shareRequestReducer(undefined, { type: 'request' }).status, SHARE_REQUEST_STATUS.asked);
});

test('the words a child reads name the tutor and promise nothing is shared yet', () => {
  const copy = shareRequestCopy({ status: 'asked', tutorName: 'Mrs Bello' });
  assert.equal(copy.askTitle, 'Your tutor wants you to share your screen');
  assert.match(copy.askBody, /Mrs Bello/);
  assert.match(copy.askBody, /Nothing is shared until you press Allow sharing/);
  assert.equal(copy.allow, 'Allow sharing');
  assert.equal(copy.decline, 'Decline');

  const unnamed = shareRequestCopy({ status: 'asked' });
  assert.match(unnamed.askBody, /Your tutor/, 'a missing name still reads as a person');

  const tutor = shareRequestCopy({ status: 'asked' }, { childName: 'Adé' });
  assert.equal(tutor.waiting, 'Waiting for Adé to allow screen sharing.');
  assert.equal(tutor.declinedNotice, 'Adé declined to share their screen.');
  assert.equal(tutor.stopChild, 'Stop child sharing');
});

test('the child is asked on a card and cannot press anything else', () => {
  const asked = dockMarkup({
    role: 'learner',
    permissions: DEFAULT_PERMISSIONS,
    shareRequest: { status: 'asked', tutorName: 'Mrs Bello' },
  });
  assert.match(asked, /role="dialog" aria-modal="true"/);
  assert.match(asked, /Your tutor wants you to share your screen/);
  assert.match(asked, /data-dock-action="allow-share"[\s\S]*Allow sharing/);
  assert.match(asked, /data-dock-action="decline-share"[\s\S]*Decline/);

  // No card once it is answered, and never one for the tutor or the observer.
  const sharing = dockMarkup({ role: 'learner', shareRequest: { status: 'sharing' } });
  assert.doesNotMatch(sharing, /data-share-request/);
  const tutor = dockMarkup({ role: 'host', shareRequest: { status: 'asked' } });
  assert.doesNotMatch(tutor, /data-share-request/, 'a tutor is never asked by the room');
});

test('the tutor keeps a strip and a stop button while the child shares', () => {
  const sharing = dockMarkup({
    role: 'host',
    permissions: DEFAULT_PERMISSIONS,
    childName: 'Adé',
    shareRequest: { status: 'sharing', childName: 'Adé' },
  });
  assert.match(sharing, /zrd-share-strip/);
  assert.match(sharing, /Adé is sharing their screen\./);
  assert.match(sharing, /data-dock-action="stop-child-share"/);

  const idle = dockMarkup({ role: 'host', permissions: DEFAULT_PERMISSIONS, shareRequest: { status: 'idle' } });
  assert.doesNotMatch(idle, /zrd-share-strip/);
});

test('the tutor share panel offers their own screen and the request', () => {
  const panel = dockMarkup({ role: 'host', permissions: DEFAULT_PERMISSIONS, panel: 'share', childName: 'Adé' });
  assert.match(panel, /data-dock-action="press" data-dock-id="share"[\s\S]*Share my screen/);
  assert.match(panel, /data-dock-action="request-share"[\s\S]*Request child to share screen/);
  assert.doesNotMatch(panel, /data-dock-action="stop-child-share"/, 'nothing to stop yet');

  const learnerPanel = dockMarkup({ role: 'learner', permissions: DEFAULT_PERMISSIONS, panel: 'share' });
  assert.doesNotMatch(learnerPanel, /data-dock-action="request-share"/, 'a child cannot ask themselves');
  assert.match(learnerPanel, /Screen sharing opens when your tutor asks for it\./);
});

test('both people see the recording light', () => {
  for (const role of ['host', 'learner']) {
    const markup = dockMarkup({ role, recording: true });
    assert.match(markup, /class="zrd-rec" role="status"/, `${role} is told the lesson is recording`);
    assert.match(markup, /Recording/);
  }
  assert.doesNotMatch(dockMarkup({ role: 'learner', recording: false }), /class="zrd-rec"/);
});
