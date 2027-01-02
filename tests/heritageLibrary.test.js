import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  AGE_GROUPS,
  BOOKS,
  HERITAGE_VERSION,
  LANGUAGES,
  ageBookCounts,
  ageCountLabel,
  bookMetaLabel,
  catalogueLabel,
  filterHeritageBooks,
  findBook,
  heritageTotals,
  languageCodeFor,
  languageLabelFor,
  readingFor,
  statsLine,
} from '../src/heritageLibraryCatalog.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => readFile(new URL(`../${file}`, import.meta.url), 'utf8');

const html = await read('heritage-library.html');
const css = await read('styles/heritage-library.css');
const pageSource = await read('src/heritageLibraryPage.js');
const appSource = await read('app.js');

function assetExists(url) {
  return existsSync(path.join(root, 'public', url.replace(/^\//, '')));
}

test('the V22.0 catalogue matches the attached summary numbers', () => {
  assert.equal(HERITAGE_VERSION, 'V22.0');
  assert.deepEqual(heritageTotals(), { books: 21, chapters: 164, passages: 512 });
  assert.equal(statsLine(), 'V22.0 · 21 Books · 164 Chapters · 512 Passages');
  assert.equal(catalogueLabel(BOOKS.length), '21 · Catalogue');
});

test('the five age groups carry the attached names and book counts', () => {
  assert.deepEqual(AGE_GROUPS.map((group) => group.age), ['3–5', '6–8', '9–12', '13–15', '16+']);
  assert.deepEqual(AGE_GROUPS.map((group) => group.name), [
    'Little Explorers',
    'Young Adventurers',
    'Curious Champions',
    'Heritage Explorers',
    'Heritage Ambassadors',
  ]);
  assert.deepEqual(ageBookCounts(), { '3–5': 5, '6–8': 4, '9–12': 4, '13–15': 4, '16+': 4 });
  assert.equal(ageCountLabel(5), '5 / 5 · Available to read');
  assert.equal(ageCountLabel(4), '4 / 4 · Available to read');
});

test('every book is complete, unique and points at real, high-quality artwork', () => {
  const ids = new Set();
  const labels = new Set(LANGUAGES.map((language) => language.label));
  for (const book of BOOKS) {
    assert.ok(AGE_GROUPS.some((group) => group.age === book.age), `${book.id} uses a known age group`);
    assert.ok(!ids.has(book.id), `${book.id} is unique`);
    ids.add(book.id);
    assert.ok(book.title.trim().length > 2);
    assert.ok(Number.isInteger(book.chapters) && book.chapters > 0);
    assert.ok(Number.isInteger(book.passages) && book.passages > 0);
    assert.ok(book.category.trim().length > 2);
    assert.ok(book.languages.length > 0, `${book.id} lists its languages`);
    for (const language of book.languages) assert.ok(labels.has(language), `${book.id} language ${language}`);
    assert.ok(book.story.en.length > 0, `${book.id} has an English passage`);
    for (const [heading, body] of book.story.en) {
      assert.ok(heading.trim().length > 2 && body.trim().length > 30, `${book.id} passage is real copy`);
    }
    assert.ok(book.image.alt.length > 10, `${book.id} needs alt text`);
    assert.ok(assetExists(book.image.src), `${book.id} image missing: ${book.image.src}`);
    assert.match(book.image.src, /\/assets\/aistudio\/v5-.*-800_|v5-scene-.*-480_/, `${book.id} uses a card-sized image`);
    for (const candidate of book.image.srcset.split(', ')) {
      const url = candidate.split(' ')[0];
      assert.ok(assetExists(url), `${book.id} srcset file missing: ${url}`);
    }
  }
});

test('age group cards each use their own artwork file', () => {
  const sources = AGE_GROUPS.map((group) => group.image.src);
  assert.equal(new Set(sources).size, sources.length, 'two age cards share one photo');
  for (const group of AGE_GROUPS) {
    assert.ok(assetExists(group.image.src), `${group.label} image missing: ${group.image.src}`);
    assert.ok(group.image.alt.length > 10, `${group.label} needs alt text`);
    for (const candidate of group.image.srcset.split(', ')) {
      const url = candidate.split(' ')[0];
      assert.ok(assetExists(url), `${group.label} srcset file missing: ${url}`);
    }
  }
});

test('the attached catalogue lists every visible book with its exact details', () => {
  const expected = [
    ['ade-and-the-fallen-books', 'Adé and the Fallen Books', '3–5', 4, 'Character, Morals & Wisdom', ['English', 'Yorùbá', 'Igbo', 'Hausa', 'Kiswahili']],
    ['the-colourful-kite', 'The Colourful Kite', '6–8', 6, 'Character, Morals & Wisdom', ['English', 'Yorùbá']],
    ['the-mystery-of-the-missing-market-money', 'The Mystery of the Missing Market Money', '9–12', 8, 'Mysteries & Great Adventures', ['English', 'Yorùbá']],
    ['the-festival-that-nearly-failed', 'The Festival That Nearly Failed', '13–15', 10, 'Culture, Festivals & Traditions', ['English', 'Yorùbá']],
    ['the-price-of-a-good-name', 'The Price of a Good Name', '16+', 12, 'Character, Morals & Wisdom', ['English', 'Yorùbá']],
    ['the-little-robot-who-learnt-to-share', 'The Little Robot Who Learnt to Share', '3–5', 4, 'Robotics & Technology', ['English', 'Yorùbá', 'Igbo', 'Hausa', 'Kiswahili']],
    ['grandmas-solar-powered-garden', "Grandma's Solar-Powered Garden", '6–8', 6, 'Science & Nature', ['English', 'Yorùbá', 'Kiswahili']],
    ['anike-and-the-ai-mystery', 'Ànìké and the AI Mystery', '9–12', 8, 'AI & Digital Literacy', ['English', 'Yorùbá']],
    ['mission-to-mars', 'Mission to Mars', '13–15', 10, 'Space & Engineering', ['English', 'Yorùbá']],
    ['the-scientists-ethical-dilemma', "The Scientist's Ethical Dilemma", '16+', 12, 'Science & Ethics', ['English', 'Yorùbá']],
    ['the-children-of-the-water-garden', 'The Children of the Water Garden', '9–12', 8, 'Animals, Nature & Environment', ['English']],
    ['the-young-inventors-of-eko', 'The Young Inventors of Èkó', '9–12', 8, 'Science & Innovation', ['English']],
    ['the-musicians-archive', "The Musician's Archive", '16+', 12, 'Culture, Festivals & Traditions', ['English']],
    ['the-code-that-changed-our-town', 'The Code That Changed Our Town', '13–15', 10, 'Science & Innovation', ['English']],
    ['the-climate-of-home', 'The Climate of Home', '16+', 12, 'Animals, Nature & Environment', ['English']],
    ['grandmothers-story-basket', "Grandmother's Story Basket", '3–5', 4, 'Folktales & Legends', ['English']],
    ['the-little-palace-gardener', 'The Little Palace Gardener', '3–5', 4, 'Kings, Queens & Kingdoms', ['English']],
    ['the-mystery-of-the-missing-bracelet', 'The Mystery of the Missing Bracelet', '6–8', 6, 'Mysteries & Great Adventures', ['English']],
    ['the-little-inventor-of-lagos', 'The Little Inventor of Lagos', '6–8', 6, 'Science & Innovation', ['English']],
    ['a-little-tortoises-big-promise', "A Little Tortoise's Big Promise", '3–5', 4, 'Folktales & Legends', ['English', 'Yorùbá', 'Igbo', 'Hausa', 'Kiswahili']],
  ];
  for (const [id, title, age, chapters, category, languages] of expected) {
    const book = findBook(id);
    assert.ok(book, `${id} is in the catalogue`);
    assert.equal(book.title, title);
    assert.equal(book.age, age);
    assert.equal(book.chapters, chapters);
    assert.equal(book.category, category);
    assert.deepEqual(book.languages, languages);
  }
  assert.deepEqual(BOOKS.slice(0, 4).map((book) => book.id), [
    'ade-and-the-fallen-books',
    'the-colourful-kite',
    'the-mystery-of-the-missing-market-money',
    'the-festival-that-nearly-failed',
  ], 'the launch row order matches the attached grid');
});

test('filters combine age and reader language and fall back safely', () => {
  assert.equal(filterHeritageBooks(BOOKS, { age: '3–5' }).length, 5);
  assert.equal(filterHeritageBooks(BOOKS, { age: '6–8' }).length, 4);
  assert.equal(filterHeritageBooks(BOOKS, { age: '9–12' }).length, 4);
  assert.equal(filterHeritageBooks(BOOKS, { age: '16+' }).length, 4);
  assert.equal(filterHeritageBooks(BOOKS, { language: 'en' }).length, 21);
  assert.equal(filterHeritageBooks(BOOKS, { language: 'yo' }).length, 11);
  assert.equal(filterHeritageBooks(BOOKS, { language: 'ig' }).length, 3);
  assert.equal(filterHeritageBooks(BOOKS, { language: 'ha' }).length, 3);
  assert.equal(filterHeritageBooks(BOOKS, { language: 'sw' }).length, 4);
  assert.equal(filterHeritageBooks(BOOKS, { age: '3–5', language: 'ig' }).length, 3);
  assert.equal(filterHeritageBooks(BOOKS, { age: '9–12', language: 'ig' }).length, 0);
  assert.equal(filterHeritageBooks(BOOKS, { age: '6–8', language: 'sw' }).length, 1);
  assert.equal(filterHeritageBooks(BOOKS, { age: '99–100' }).length, 21);
  assert.equal(filterHeritageBooks(BOOKS, {}).length, BOOKS.length);
});

test('reader language resolves by code, name and fallback', () => {
  assert.equal(languageCodeFor('en'), 'en');
  assert.equal(languageCodeFor('Yorùbá'), 'yo');
  assert.equal(languageCodeFor('yoruba'), 'yo');
  assert.equal(languageCodeFor('Kiswahili'), 'sw');
  assert.equal(languageCodeFor('fr'), 'en');
  assert.equal(languageLabelFor('ig'), 'Igbo');
  assert.equal(languageLabelFor('Hausa'), 'Hausa');
  assert.equal(readingFor(findBook('ade-and-the-fallen-books'), 'yo').label, 'Yorùbá');
  assert.equal(readingFor(findBook('ade-and-the-fallen-books'), 'yo').passages.length, 2);
  assert.equal(readingFor(findBook('ade-and-the-fallen-books'), 'ig').label, 'English');
  assert.equal(readingFor(findBook('the-festival-that-nearly-failed'), 'yo').label, 'English');
  assert.equal(readingFor(findBook('the-children-of-the-water-garden'), 'yo').label, 'English');
  assert.equal(bookMetaLabel(findBook('ade-and-the-fallen-books')), '4 Chapters · Character, Morals & Wisdom');
  assert.equal(bookMetaLabel(findBook('the-little-robot-who-learnt-to-share')), '4 Chapters · Robotics & Technology');
  assert.equal(bookMetaLabel(findBook('the-price-of-a-good-name')), '12 Chapters · Character, Morals & Wisdom');
});

test('the page ships the V22.0 layout, reader dialog and no old library markup', () => {
  assert.match(html, /<title>Heritage Library \| Ìdíléwa<\/title>/);
  assert.match(html, /<link rel="stylesheet" href="\/design-system\.css">/);
  assert.match(html, /<link rel="stylesheet" href="\/styles\/heritage-library\.css">/);
  assert.match(html, /<script type="module" src="\/src\/heritageLibraryPage\.js"><\/script>/);
  assert.doesNotMatch(html, /styles\.css|dashboardSkin\.css|app\.js/);
  assert.match(html, /<header class="idch" data-idch>/, 'the page now opens with the shared header');
  assert.match(html, /<h1 class="lib-hero-title" id="library-title">Stories that carry our heritage forward\.<\/h1>/);
  assert.match(html, /<h2 id="age-groups-title">Choose your age group<\/h2>/);
  assert.match(html, /Find stories made for your learning stage\./);
  assert.match(html, /<h2 id="reading-adventure-title">Choose a reading adventure<\/h2>/);
  assert.match(html, /Heritage, character, science, technology and future skills\./);
  assert.match(html, /Only show books available in my language/);
  assert.match(html, /<h2>Culture &amp; wisdom<\/h2>/);
  assert.match(html, /Explore stories, wisdom and cultural learning activities\./);
  assert.match(html, /id="explore-collections">Explore collections<\/button>/);
  assert.match(html, /<h2>Build your bookshelf<\/h2>/);
  assert.match(html, /Save favourite stories on this device\./);
  assert.match(html, /id="open-bookshelf">My bookshelf<\/button>/);
  assert.match(html, /id="bookshelf"[\s\S]*?id="bookshelf-body"/);
  assert.match(html, /v5-m-about-800_d709fba7\.webp/);
  assert.match(html, /v5-m-heritage-800_c52efde9\.webp/);
  assert.match(html, /alt="An elder reading a story book to a young girl on a bench"/);
  assert.match(html, /fetchpriority="high"/);
  for (const id of ['age-grid', 'book-grid', 'reader', 'reader-body', 'bookshelf', 'bookshelf-body', 'library-stats', 'library-catalogue-link', 'library-status', 'library-empty', 'my-language', 'explore-collections', 'open-bookshelf']) {
    assert.match(html, new RegExp(`id="${id}"`), `${id} is present`);
  }
  assert.doesNotMatch(html, /Heritage &amp; Stories Library|Most Read Stories|300-concept|Editorial status|age journey/i);
  assert.equal(/text-transform:\s*(uppercase|lowercase)/i.test(html), false);
  assert.equal(/text-transform:\s*(uppercase|lowercase)/i.test(css), false);
});

test('the stylesheet keeps the attached palette, breakpoints and reduced motion', () => {
  assert.match(css, /--lib-bg: #f6fbf8/);
  assert.match(css, /--lib-ink: #143b2b/);
  assert.match(css, /--lib-rose: #a61e5c/);
  assert.match(css, /--lib-sky: #0e6ba8/);
  assert.match(css, /--lib-violet: #6b3fb5/);
  assert.match(css, /--lib-amber: #966109/);
  assert.match(css, /\.lib-age-grid\s*\{[\s\S]*?grid-template-columns:\s*repeat\(auto-fit, minmax\(150px, 1fr\)\)/);
  assert.match(css, /@media \(min-width: 760px\)/);
  assert.match(css, /@media \(min-width: 1040px\)/);
  assert.match(css, /@media \(max-width: 380px\)/);
  assert.match(css, /\.lib-book-grid\s*\{[\s\S]*?grid-template-columns: repeat\(auto-fill, minmax\(210px, 1fr\)\)/);
  assert.match(css, /@media \(min-width: 1040px\) \{[\s\S]*?\.lib-book-grid \{ grid-template-columns: repeat\(4, minmax\(0, 1fr\)\); gap: 16px; \}/);
  assert.match(css, /prefers-reduced-motion/);
});

test('the page renders age cards, favourites and the reader from the catalogue', () => {
  assert.match(pageSource, /from '\.\/heritageLibraryCatalog\.js'/);
  assert.match(pageSource, /dataset\.action = 'heritage-age'/);
  assert.match(pageSource, /dataset\.action = 'heritage-favourite'/);
  assert.match(pageSource, /dataset\.action = 'heritage-read'/);
  assert.match(pageSource, /loading = 'lazy'/);
  assert.match(pageSource, /dialog\.showModal\(\)/);
  assert.match(pageSource, /idilewa-site-language/);
  assert.match(pageSource, /idilewa-heritage-favourites/);
  assert.match(pageSource, /function openBookshelf/);
  assert.match(pageSource, /dataset\.action = 'heritage-shelf-remove'/);
  assert.match(pageSource, /scrollToLibrary\('age-groups'\)/);
});

test('the page builds as a standalone route and the old library is gone', async () => {
  const config = await read('vite.config.js');
  assert.match(config, /'heritage-library'/);

  const { standalonePages } = await import('../src/standaloneAppRoutes.js');
  assert.equal(standalonePages.has('heritage-library'), true);

  for (const removed of ['src/heritageLibrary.js', 'src/heritageLibrary.css', 'src/heritageLibraryData.js']) {
    assert.equal(existsSync(path.join(root, removed)), false, `${removed} was removed`);
  }
  assert.equal(existsSync(path.join(root, 'public/assets/heritage-library')), false, 'old library images were removed');
  assert.doesNotMatch(appSource, /from '\.\/src\/heritageLibrary\.js'|renderHeritageLibrary|updateHeritageCatalogue|handleHeritageAction/);
  assert.match(appSource, /if \(route === 'heritage-library'\) \{\s*window\.location\.assign\('\/heritage-library'\)/);

  const nav = await read('src/siteNav.js');
  const footer = await read('src/siteFooterMarkup.js');
  assert.match(nav, /'\/heritage-library'/);
  assert.match(footer, /'\/heritage-library'/);
});

test('the More grid carries a Heritage Library card', async () => {
  const shell = await read('src/homeAppShell.js');
  assert.match(shell, /<a class="p1-more-card" href="\/heritage-library">.*?<strong>Heritage Library<\/strong><span>Stories, wisdom &amp; culture<\/span><\/a>/s);
});

test('the learner stories slideshow has no pause control', () => {
  assert.doesNotMatch(appSource, /Pause Slideshow|Play Slideshow|toggleTestAuto|testPause/);
});
