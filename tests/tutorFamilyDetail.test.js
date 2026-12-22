import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const page = await readFile(new URL('../educator-portal.html', import.meta.url), 'utf8');

const familyCardSource = page.slice(page.indexOf('function familyCard(f){'), page.indexOf('function families(){'));
const familyPageSource = page.slice(page.indexOf('function familyPage(){'), page.indexOf('function requestCard'));

test('every registered family card is a real button target, not plain text', () => {
  assert.match(familyCardSource, /<section class="card card--interactive" data-action="family" data-id="/);
  assert.match(familyCardSource, /class="family-open" data-action="family"/);
  assert.match(familyCardSource, /View family →/);
  assert.match(familyCardSource, /chips=familyLearnerChips\(f\)/);
  assert.match(page, /function familyLearnerChips\(f\)\{[^}]*data-action="family-learner"/);
  assert.match(page, /class="child-chip child-chip--button'/);
  assert.match(page, /chip-dot/);
  assert.match(page, /<link rel="stylesheet" href="\.\/src\/tutorFamilyLinks\.css" \/>/);
});

test('a family card opens the family detail page and the side nav keeps the section lit', () => {
  assert.match(page, /page==='Registered Families'\?families\(\):page==='Family'\?familyPage\(\)/);
  assert.match(page, /s==='Registered Families'&&page==='Family'/);
  assert.match(page, /if\(a==='family'\)\{let fam=familyById\(id\)/);
  assert.match(page, /familyId=String\(fam\.id\);page='Family';render\(\)/);
});

test('the family detail names the guardian, every learner and their approval state', () => {
  assert.match(familyPageSource, /hero\(name,'Registered Family\./);
  assert.match(familyPageSource, /card\('Guardian'/);
  assert.match(familyPageSource, /card\('Learners'/);
  assert.match(familyPageSource, /class="learner-row"/);
  assert.match(familyPageSource, /Approved · Ready To Book A Lesson/);
  assert.match(familyPageSource, /Awaiting Guardian Approval Before Lessons Can Be Arranged/);
  assert.match(familyPageSource, /l\.ageGroup/);
  assert.match(familyPageSource, /family\.bio/);
  assert.match(familyPageSource, /Back To Families/);
});

test('an approved learner opens their record, an unapproved learner explains why not', () => {
  assert.match(page, /if\(a==='family-learner'\)\{let nm=b\.dataset\.name\|\|'',ap=approvedLearnerByName\(nm\);if\(ap\)\{go\('Learner Progress',ap\.id\);return\}/);
  assert.match(page, /has not been approved for lessons yet/);
  assert.match(page, /if\(a==='family-approve-help'\)\{toast\('Send '/);
  assert.match(page, /function approvedLearnerByName\(name\)/);
  assert.match(page, /function familyById\(id\)/);
});

test('a family that is no longer listed offers a way back instead of an empty page', () => {
  assert.match(familyPageSource, /Family Not Found/);
  assert.match(familyPageSource, /btn\('Back To Families','nav','Registered Families'\)/);
  assert.match(page, /if\(a==='refresh'\)\{location\.reload\(\);return\}/);
});
