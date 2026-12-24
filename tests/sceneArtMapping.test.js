import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { V5_ASSETS } from '../src/v5Assets.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => readFileSync(path.join(root, file), 'utf8');

const about = read('about.html');
const aboutRoute = read('src/standaloneAppRoutes.js');
const app = read('app.js');
const familyTasks = read('family-tasks.html');
const maths = read('mathematics-champions.html');
const milestone = read('milestone-achievement.html');

// Each approved photo has exactly one home, chosen for what that page teaches.
const HOMES = [
  { scene: 'sceneHeritageBeads', page: 'about', files: [about, aboutRoute] },
  { scene: 'sceneOralRecording', page: 'voice lessons', files: [app] },
  { scene: 'scenePlayBeads', page: 'kids', files: [app] },
  { scene: 'sceneCraftBuild', page: 'adult learning', files: [app] },
  { scene: 'sceneRainMeasure', page: 'mathematics champions', files: [maths] },
  { scene: 'sceneGardenLab', page: 'family tasks', files: [familyTasks] },
  { scene: 'sceneCraftProud', page: 'adventure complete', files: [milestone] },
];

const fileName = (url) => url.split('/').pop();

test('every approved photo ships with both of its files', () => {
  for (const { scene } of HOMES) {
    const asset = V5_ASSETS[scene];
    assert.ok(asset, `${scene} must be in the manifest`);
    for (const url of [asset.sm, asset.full]) {
      const onDisk = path.join(root, 'public', 'assets', 'aistudio', fileName(url));
      assert.ok(existsSync(onDisk), `${fileName(url)} must exist in public/assets/aistudio`);
    }
    assert.match(asset.srcset, new RegExp(` ${asset.smWidth}w`), `${scene} small width is declared`);
    assert.match(asset.srcset, new RegExp(` ${asset.width}w`), `${scene} full width is declared`);
    assert.equal(asset.sm.includes(`-${asset.smWidth}_`), true, `${scene} small file is named for its width`);
  }
});

test('each photo appears on the page it was chosen for', () => {
  for (const { scene, page, files } of HOMES) {
    const name = fileName(V5_ASSETS[scene].full);
    // Static pages point at the file; in-app pages point at the manifest key.
    assert.ok(
      files.some((file) => file.includes(name) || file.includes(`'${scene}'`)),
      `${scene} (${name}) must appear on the ${page} page`,
    );
  }
});

test('no approved photo is left unused', () => {
  const pages = [about, aboutRoute, app, familyTasks, maths, milestone].join('\n');
  for (const { scene } of HOMES) {
    const used = pages.includes(fileName(V5_ASSETS[scene].full)) || pages.includes(`'${scene}'`);
    assert.ok(used, `${scene} must be placed somewhere`);
  }
});

test('every placement reserves its box and describes itself', () => {
  const placements = [about, aboutRoute, familyTasks, maths, milestone];
  for (const file of placements) {
    for (const { scene } of HOMES) {
      const name = fileName(V5_ASSETS[scene].full);
      const small = fileName(V5_ASSETS[scene].sm);
      if (!file.includes(name) && !file.includes(small)) continue;
      const tag = file.match(new RegExp(`<img[^>]*(${name}|${small})[^>]*>`))[0];
      assert.match(tag, /alt="[^"]{15,}"/, `${scene} needs real alt text`);
      assert.match(tag, /width="\d+"/, `${scene} needs a width`);
      assert.match(tag, /height="\d+"/, `${scene} needs a height`);
    }
  }
});

test('the page heroes use the approved scenes instead of the retired art', () => {
  assert.ok(about.includes('v5-scene-heritage-beads'), 'the about page shows the heritage scene');
  assert.doesNotMatch(about, /v5-m-about_2ff618e3/, 'the retired about artwork is gone');
  assert.ok(familyTasks.includes('v5-scene-garden-lab'), 'family tasks shows the garden scene');
  assert.doesNotMatch(familyTasks, /ft-hero-mark/, 'the placeholder icon is gone');
  assert.ok(maths.includes('v5-scene-rain-measure'), 'mathematics champions shows the measuring scene');
  assert.doesNotMatch(maths, /alt="Happy mathematics learners" src="data:image/, 'the base64 hero is retired');
  assert.match(milestone, /Adventure complete!<\/h2><img class="report-art"[^>]*v5-scene-craft-proud/,
    'the celebration card opens with the finished-work photo');
});

test('the in-app page heroes map to the scenes they teach', () => {
  const map = app.slice(app.indexOf('const PAGE_HERO_SCENE'), app.indexOf('const PAGE_META'));
  assert.match(map, /voice_lessons: 'sceneOralRecording'/);
  assert.match(map, /adult: 'sceneCraftBuild'/);
  assert.match(map, /about: 'sceneHeritageBeads'/);
  assert.match(map, /kids: 'scenePlayBeads'/);
  assert.match(app, /const heroScene = V5_ASSETS\[PAGE_HERO_SCENE\[key\]\]/, 'the hero reads the map');
  assert.match(app, /srcset="\$\{heroScene\.srcset\}"/, 'the hero ships its responsive set');
});
