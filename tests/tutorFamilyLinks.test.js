import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  findApprovedLearner,
  learnerStatus,
  renderFamilyCard,
  renderFamilyDetail,
} from '../src/tutorFamilyLinks.js';

const root = path.join(import.meta.dirname, '..');
const workspace = readFileSync(path.join(root, 'src/tutorWorkspace.js'), 'utf8');
const css = readFileSync(path.join(root, 'src/tutorFamilyLinks.css'), 'utf8');
const page = readFileSync(path.join(root, 'tutor-workspace.html'), 'utf8');

const family = {
  id: 'fam-1',
  name: 'HAMMED ONILUDE',
  bio: '',
  avatarUrl: null,
  learners: [{ name: 'karen' }, { name: 'Kasala' }, { name: 'Adé' }],
};
const approved = [
  { name: 'Karen', childId: 'child-1' },
  { name: 'Adé', childId: 'child-2' },
];

test('a family learner is matched to their approved record regardless of case or tone marks', () => {
  assert.equal(findApprovedLearner(approved, 'karen')?.childId, 'child-1');
  assert.equal(findApprovedLearner(approved, 'KAREN')?.childId, 'child-1');
  assert.equal(findApprovedLearner(approved, 'ade')?.childId, 'child-2');
  assert.equal(findApprovedLearner(approved, 'Kasala'), null);
  assert.equal(findApprovedLearner(null, 'karen'), null);
  assert.equal(findApprovedLearner(approved, ''), null);
});

test('learner status says plainly whether lessons can be arranged', () => {
  assert.match(learnerStatus(true), /Approved/);
  assert.match(learnerStatus(false), /Awaiting guardian approval/);
});

test('every family card opens the family', () => {
  const markup = renderFamilyCard(family, approved);
  assert.match(markup, /class="card card--interactive" data-action="family" data-id="fam-1"/);
  assert.match(markup, /<button type="button" class="family-open" data-action="family" data-id="fam-1">HAMMED ONILUDE<\/button>/);
  assert.match(markup, /View family →/);
});

test('every learner chip is a real button that carries the learner name', () => {
  const markup = renderFamilyCard(family, approved);
  const chips = markup.match(/<button type="button" class="child-chip child-chip--button/g) || [];
  assert.equal(chips.length, 3);
  assert.match(markup, /data-action="family-learner" data-id="fam-1" data-name="karen"/);
  assert.match(markup, /aria-label="Open karen"/);
  assert.match(markup, /aria-label="View Kasala"/);
  assert.equal((markup.match(/chip-dot/g) || []).length, 2, 'only approved learners carry the ready dot');
});

test('an approved learner can be booked straight from the family page', () => {
  const markup = renderFamilyDetail(family, approved);
  assert.match(markup, /data-action="book" data-id="child-1"/);
  assert.match(markup, /data-action="progress" data-id="child-2"/);
  assert.match(markup, /Approved · ready to book a lesson/);
});

test('an unapproved learner is offered the guardian route instead', () => {
  const markup = renderFamilyDetail(family, approved);
  assert.match(markup, /data-action="family-approve-help" data-id="fam-1" data-name="Kasala"/);
  assert.match(markup, /Awaiting guardian approval/);
  assert.equal((markup.match(/data-action="book"/g) || []).length, 2);
});

test('a family name cannot inject markup', () => {
  const markup = renderFamilyCard({ id: 'x', name: '<img src=x onerror=alert(1)>', learners: [] }, []);
  assert.ok(!markup.includes('<img src=x'), 'raw tag escaped');
  assert.match(markup, /&lt;img src=x onerror=alert\(1\)&gt;/);
});

test('the workspace routes the family actions and renders the family page', () => {
  assert.match(workspace, /import \{ findApprovedLearner, renderFamilyCard, renderFamilyDetail \} from '\.\/tutorFamilyLinks\.js'/);
  assert.match(workspace, /if \(action === 'family'\)/);
  assert.match(workspace, /if \(action === 'family-learner'\)/);
  assert.match(workspace, /if \(action === 'family-approve-help'\)/);
  assert.match(workspace, /if \(state\.page === 'Family'\)/);
  assert.match(workspace, /families\.map\(\(family\) => renderFamilyCard\(family, state\.learners\)\)/);
});

test('the cards stay usable by keyboard and quiet for reduced motion', () => {
  assert.match(css, /\.card--interactive \{[\s\S]*cursor: pointer/);
  assert.match(css, /\.family-open:focus-visible/);
  assert.match(css, /\.child-chip--button:focus-visible/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(page, /tutorFamilyLinks\.css/);
});
