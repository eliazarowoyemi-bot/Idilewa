import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import { HOME_VISIT_KEY, displayName, gateMarkup, installHomeRoleGate, roleGateKind } from '../src/homeRoleGate.js';

const root = path.join(import.meta.dirname, '..');
const indexSource = readFileSync(path.join(root, 'index.html'), 'utf8');
const splashSource = readFileSync(path.join(root, 'src/splashReveal.js'), 'utf8');
const progressSource = readFileSync(path.join(root, 'src/homepageProgressSync.js'), 'utf8');
const gateStyles = readFileSync(path.join(root, 'src/homeRoleGate.css'), 'utf8');
const appSource = readFileSync(path.join(root, 'app.js'), 'utf8');
const educatorSource = readFileSync(path.join(root, 'educator-portal.html'), 'utf8');
const tutorWorkspaceSource = readFileSync(path.join(root, 'src/tutorWorkspace.js'), 'utf8');
const tutorWorkspacePage = readFileSync(path.join(root, 'tutor-workspace.html'), 'utf8');

function fakeDom() {
  const created = [];
  const classes = new Set();
  const elements = {
    'site-header': { attributes: {}, setAttribute(name) { this.attributes[name] = true; }, removeAttribute(name) { delete this.attributes[name]; } },
    main: { attributes: {}, setAttribute(name) { this.attributes[name] = true; }, removeAttribute(name) { delete this.attributes[name]; } },
    learning: { scrolled: null, scrollIntoView(options) { this.scrolled = options; } },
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
      style: { values: {}, setProperty(name, value) { this.values[name] = value; } },
      innerHTML: '',
      removed: false,
      remove() { this.removed = true; },
      querySelector() { return null; },
      addEventListener() {},
    }),
    getElementById: (id) => elements[id] || null,
  };
  return { documentObject, classes, created, elements };
}

function fakeWindow(user, search = '') {
  const listeners = new Map();
  const assigned = [];
  return {
    addEventListener: (name, handler) => listeners.set(name, handler),
    removeEventListener: (name) => listeners.delete(name),
    listeners,
    assigned,
    location: { assign: (destination) => assigned.push(destination), search },
    user,
  };
}

function fakeSessionStorage() {
  const store = new Map();
  return {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key),
  };
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test('every signed-in role is greeted, guests are not', () => {
  assert.equal(roleGateKind('parent'), 'parent');
  assert.equal(roleGateKind('tutor'), 'tutor');
  assert.equal(roleGateKind('educator'), 'tutor');
  assert.equal(roleGateKind('child'), 'learner');
  assert.equal(roleGateKind('adult'), 'learner');
  assert.equal(roleGateKind(''), '');
  assert.equal(roleGateKind('guest'), '');
});

test('the greeting is title case, never shouted', () => {
  assert.equal(displayName('Hammedy Oni'), 'Hammedy Oni');
  assert.equal(displayName('samuel owoyemi'), 'Samuel Owoyemi');
  assert.equal(displayName('  samuel   owoyemi '), 'Samuel Owoyemi');
  assert.equal(displayName("o'brien mcdonald"), "O'Brien Mcdonald");
  assert.equal(displayName(''), '');
  assert.match(gateMarkup('parent', 'Hammedy Oni'), /<p class="id-gate__eyebrow">Signed In As Hammedy Oni<\/p>/);
  assert.match(gateMarkup('tutor', 'samuel owoyemi'), />Signed In As Samuel Owoyemi</);
  assert.doesNotMatch(gateStyles, /\.id-gate__eyebrow \{[^}]*text-transform: uppercase/);
});

test('each role is handed off to its own page', () => {
  const parent = gateMarkup('parent', 'Ada Obi');
  assert.match(parent, /Taking you to your dashboard/);
  assert.match(parent, /<a class="id-gate__primary" href="\/parents\.html#\/parent-dashboard"[^>]*>Open the parent dashboard<\/a>/);

  const tutor = gateMarkup('tutor', 'Ada Obi');
  assert.match(tutor, /Taking you to the tutor portal/);
  assert.match(tutor, /<a class="id-gate__primary" href="\/educator-portal\.html#\/tutor-dashboard"[^>]*>Open the tutor portal<\/a>/);

  const learner = gateMarkup('learner', 'Ada Obi');
  assert.match(learner, /Your lessons are ready/);
  assert.match(learner, /<button class="id-gate__primary" type="button" data-gate-action="handoff">Start learning<\/button>/);
  assert.doesNotMatch(learner, /href=/);

  assert.equal(gateMarkup('guest'), '');
});

test('the card never offers a sign-out', () => {
  for (const kind of ['parent', 'tutor', 'learner']) {
    const markup = gateMarkup(kind, 'Ada Obi');
    assert.doesNotMatch(markup, /Sign out/i);
    assert.doesNotMatch(markup, /use-child-account/);
    assert.equal((markup.match(/id-gate__progress/g) || []).length, 1);
  }
});

test('a parent is carried to the dashboard on its own after the hand-off delay', async () => {
  const { documentObject, classes, created, elements } = fakeDom();
  const windowObject = fakeWindow({ id: 'p1', role: 'parent', name: 'Ada Obi' });

  const dispose = installHomeRoleGate({
    documentObject,
    windowObject,
    getUser: () => windowObject.user,
    handoffDelayMs: 5,
  });

  assert.equal(created.length, 1);
  assert.equal(created[0].dataset.role, 'parent');
  assert.match(created[0].innerHTML, /Signed In As Ada Obi/);
  assert.equal(elements['site-header'].attributes.inert, true);
  assert.equal(classes.has('id-gate-lock'), true);
  assert.deepEqual(windowObject.assigned, []);

  await wait(30);
  assert.deepEqual(windowObject.assigned, ['/parents.html#/parent-dashboard']);

  dispose();
});

test('a tutor is carried to the tutor portal', async () => {
  const { documentObject } = fakeDom();
  const windowObject = fakeWindow({ id: 't1', role: 'educator', name: 'Samuel Owoyemi' });

  const dispose = installHomeRoleGate({
    documentObject,
    windowObject,
    getUser: () => windowObject.user,
    handoffDelayMs: 5,
  });

  await wait(30);
  assert.deepEqual(windowObject.assigned, ['/educator-portal.html#/tutor-dashboard']);
  dispose();
});

test('a learner stays on the learning space and the card steps aside', async () => {
  const { documentObject, created, elements, classes } = fakeDom();
  const windowObject = fakeWindow({ id: 'c1', role: 'child', name: 'Ada Obi' });

  const dispose = installHomeRoleGate({
    documentObject,
    windowObject,
    getUser: () => windowObject.user,
    handoffDelayMs: 5,
  });

  assert.equal(created.length, 1);
  assert.equal(created[0].dataset.role, 'learner');

  await wait(30);
  assert.deepEqual(windowObject.assigned, []);
  assert.equal(created[0].removed, true);
  assert.equal(elements['site-header'].attributes.inert, undefined);
  assert.equal(classes.has('id-gate-lock'), false);
  assert.equal(elements.learning.scrolled?.block, 'start');

  windowObject.listeners.get('idilewa:auth-state-changed')();
  assert.equal(created.length, 1, 'the card does not come back for the same learner');

  dispose();
});

test('a guest never sees the card', () => {
  for (const user of [null, { role: 'guest' }]) {
    const { documentObject, created } = fakeDom();
    installHomeRoleGate({
      documentObject,
      windowObject: fakeWindow(user),
      getUser: () => user,
      handoffDelayMs: 5,
    });
    assert.equal(created.length, 0);
  }
});

test('a parent who taps Home from the dashboard stays on the homepage', async () => {
  const storage = fakeSessionStorage();
  const { documentObject, created } = fakeDom();
  const windowObject = { ...fakeWindow({ id: 'p1', role: 'parent', name: 'Ada Obi' }, '?visit=home'), sessionStorage: storage };

  const dispose = installHomeRoleGate({
    documentObject,
    windowObject,
    getUser: () => windowObject.user,
    handoffDelayMs: 5,
  });

  assert.equal(created.length, 0);
  assert.equal(storage.getItem(HOME_VISIT_KEY), '1');
  await wait(30);
  assert.deepEqual(windowObject.assigned, []);
  dispose();

  // Browsing another homepage tab keeps the same visit choice for the tab.
  const nextDom = fakeDom();
  const nextWindow = { ...fakeWindow({ id: 't1', role: 'educator', name: 'Samuel Owoyemi' }, '?view=academy'), sessionStorage: storage };
  const disposeNext = installHomeRoleGate({
    documentObject: nextDom.documentObject,
    windowObject: nextWindow,
    getUser: () => nextWindow.user,
    handoffDelayMs: 5,
  });
  assert.equal(nextDom.created.length, 0);
  await wait(30);
  assert.deepEqual(nextWindow.assigned, []);
  disposeNext();
});

test('a homepage section link such as ?view=academy is not taken away from a parent', async () => {
  const storage = fakeSessionStorage();
  const { documentObject, created } = fakeDom();
  const windowObject = { ...fakeWindow({ id: 'p1', role: 'parent', name: 'Ada Obi' }, '?view=academy'), sessionStorage: storage };

  const dispose = installHomeRoleGate({
    documentObject,
    windowObject,
    getUser: () => windowObject.user,
    handoffDelayMs: 5,
  });

  assert.equal(created.length, 0);
  await wait(30);
  assert.deepEqual(windowObject.assigned, []);
  dispose();

  // The section link is not remembered, so a plain visit still greets them.
  const plainDom = fakeDom();
  const plainWindow = { ...fakeWindow({ id: 'p1', role: 'parent', name: 'Ada Obi' }, ''), sessionStorage: storage };
  const disposePlain = installHomeRoleGate({
    documentObject: plainDom.documentObject,
    windowObject: plainWindow,
    getUser: () => plainWindow.user,
    handoffDelayMs: 5,
  });
  assert.equal(plainDom.created.length, 1);
  await wait(30);
  assert.deepEqual(plainWindow.assigned, ['/parents.html#/parent-dashboard']);
  disposePlain();
});

test('every dashboard Home link asks the homepage to skip the hand-off card', () => {
  assert.match(appSource, /const PARENT_DASHBOARD_NAV = \[\s*\{ href: '\/\?visit=home', label: 'Home', icon: 'home' \}/);
  assert.match(appSource, /class="family-topbar-home" href="\/\?visit=home"/);
  assert.match(educatorSource, /class="side-home" href="\/\?visit=home"/);
  assert.match(educatorSource, /class="brand" href="\/\?visit=home"/);
  assert.match(tutorWorkspaceSource, /class="side-home" href="\/\?visit=home"/);
  assert.match(tutorWorkspacePage, /class="brand" href="\/\?visit=home"/);
});

test('the homepage loads the gate and the splash opens the sign-in popup instead of redirecting', () => {
  assert.match(indexSource, /src="\.\/src\/homeRoleGate\.js"/);
  assert.match(splashSource, /openAuthDialog\(\{ role: 'parent', mode: 'signin' \}\)/);
  assert.match(splashSource, /import\('\.\/authDialog\.js'\)/);
  assert.doesNotMatch(splashSource, /parents\.html#\/parent-login/);
  assert.doesNotMatch(progressSource, /parents\.html#\/parent-dashboard/);
  assert.doesNotMatch(progressSource, /educator-portal\.html#\/tutor-dashboard/);
});
