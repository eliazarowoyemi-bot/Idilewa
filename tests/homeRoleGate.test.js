import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import { gateMarkup, installHomeRoleGate, roleGateKind } from '../src/homeRoleGate.js';

const root = path.join(import.meta.dirname, '..');
const indexSource = readFileSync(path.join(root, 'index.html'), 'utf8');
const splashSource = readFileSync(path.join(root, 'src/splashReveal.js'), 'utf8');
const progressSource = readFileSync(path.join(root, 'src/homepageProgressSync.js'), 'utf8');

function fakeDom() {
  const created = [];
  const classes = new Set();
  const elements = {
    'site-header': { attributes: {}, setAttribute(name) { this.attributes[name] = true; }, removeAttribute(name) { delete this.attributes[name]; } },
    main: { attributes: {}, setAttribute(name) { this.attributes[name] = true; }, removeAttribute(name) { delete this.attributes[name]; } },
  };
  const documentObject = {
    body: { appended: [], append(node) { this.appended.push(node); created.push(node); } },
    documentElement: {
      classList: {
        add: (name) => classes.add(name),
        remove: (name) => classes.delete(name),
        contains: (name) => classes.has(name),
      },
    },
    createElement: () => ({
      dataset: {},
      innerHTML: '',
      removed: false,
      listeners: {},
      remove() { this.removed = true; },
      querySelector() { return null; },
      addEventListener() {},
    }),
    getElementById: (id) => elements[id] || null,
  };
  return { documentObject, classes, created, elements };
}

function fakeWindow(user, { onAssign } = {}) {
  const listeners = new Map();
  return {
    addEventListener: (name, handler) => listeners.set(name, handler),
    removeEventListener: (name) => listeners.delete(name),
    listeners,
    location: { assign: (destination) => onAssign?.(destination) },
    user,
  };
}

test('only parent and tutor accounts are held on the homepage gate', () => {
  assert.equal(roleGateKind('parent'), 'parent');
  assert.equal(roleGateKind('tutor'), 'tutor');
  assert.equal(roleGateKind('educator'), 'tutor');
  assert.equal(roleGateKind('child'), '');
  assert.equal(roleGateKind('adult'), '');
  assert.equal(roleGateKind(''), '');
});

test('the gate sends each account to its own portal and points children at their sign-in', () => {
  const parent = gateMarkup('parent', 'Ada Obi');
  assert.match(parent, /Signed in as Ada Obi/);
  assert.match(parent, /This is the children’s learning space/);
  assert.match(parent, /<a class="id-gate__primary" href="\/parents\.html#\/parent-dashboard">Open the parent dashboard<\/a>/);
  assert.match(parent, /learner-login/);

  const tutor = gateMarkup('tutor');
  assert.match(tutor, /Signed in as a tutor/);
  assert.match(tutor, /href="\/educator-portal\.html#\/tutor-dashboard">Open the tutor portal<\/a>/);

  assert.equal(gateMarkup('child'), '');
});

test('a signed-in parent is held on the homepage instead of being sent to a dashboard', () => {
  const { documentObject, classes, created, elements } = fakeDom();
  const windowObject = fakeWindow({ id: 'p1', role: 'parent', name: 'Ada Obi' });

  const dispose = installHomeRoleGate({
    documentObject,
    windowObject,
    getUser: () => windowObject.user,
  });

  assert.equal(created.length, 1);
  const gate = created[0];
  assert.equal(gate.dataset.role, 'parent');
  assert.match(gate.innerHTML, /Open the parent dashboard/);
  assert.equal(elements['site-header'].attributes.inert, true);
  assert.equal(elements.main.attributes.inert, true);
  assert.equal(classes.has('id-gate-lock'), true);

  windowObject.user = { id: 'c1', role: 'child' };
  windowObject.listeners.get('idilewa:auth-state-changed')();
  assert.equal(gate.removed, true);
  assert.equal(elements['site-header'].attributes.inert, undefined);
  assert.equal(classes.has('id-gate-lock'), false);

  dispose();
});

test('the gate offers the dashboard, never a sign-out that drops the parent', () => {
  for (const kind of ['parent', 'tutor']) {
    const markup = gateMarkup(kind);
    assert.doesNotMatch(markup, /<button/);
    assert.doesNotMatch(markup, /Sign out/i);
    assert.doesNotMatch(markup, /use-child-account/);
    assert.equal((markup.match(/class="id-gate__primary"/g) || []).length, 1);
  }
});

test('a learner or a guest never sees the gate', () => {
  for (const user of [null, { role: 'child' }, { role: 'adult' }]) {
    const { documentObject, created } = fakeDom();
    installHomeRoleGate({
      documentObject,
      windowObject: fakeWindow(user),
      getUser: () => user,
    });
    assert.equal(created.length, 0);
  }
});

test('the homepage loads the gate and the splash opens the sign-in popup instead of redirecting', () => {
  assert.match(indexSource, /src="\.\/src\/homeRoleGate\.js"/);
  assert.match(splashSource, /openAuthDialog\(\{ role: 'parent', mode: 'signin' \}\)/);
  assert.match(splashSource, /import\('\.\/authDialog\.js'\)/);
  assert.doesNotMatch(splashSource, /parents\.html#\/parent-login/);
  assert.doesNotMatch(progressSource, /parents\.html#\/parent-dashboard/);
  assert.doesNotMatch(progressSource, /educator-portal\.html#\/tutor-dashboard/);
});
