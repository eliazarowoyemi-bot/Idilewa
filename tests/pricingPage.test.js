import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BILLING_CATALOG,
  GBP_PLAN_PRICES,
  formatMoney,
  getPriceMinorUnits,
  yearlySavingMinorUnits,
  yearlySavingPercent,
} from '../src/billingCatalog.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const page = readFileSync(path.join(root, 'pricing.html'), 'utf8');
const css = readFileSync(path.join(root, 'src/pricingPlans.css'), 'utf8');
const script = readFileSync(path.join(root, 'src/pricingPage.js'), 'utf8');

test('the page shows the approved plan and nothing from the old one', () => {
  for (const copy of ['Free', 'Premium Learner', 'Family Plus', 'Discover and learn.',
    'Unlock your potential.', 'Learn together. Save more.', 'Recommended',
    'Choose your learning plan', 'Start for free. Unlock more learning']) {
    assert.ok(page.includes(copy), `the page must say "${copy}"`);
  }
  for (const retired of ['$49', '$29', 'Premium Plan', 'Family Plan', 'Most Popular',
    'Unlimited Child Profiles', 'pricing-tier-tab', 'class="plans"', 'Simple, Flexible Pricing']) {
    assert.ok(!page.includes(retired), `the page must not still say "${retired}"`);
  }
});

test('prices are the approved GBP prices', () => {
  assert.equal(GBP_PLAN_PRICES.premium.monthly, 999);
  assert.equal(GBP_PLAN_PRICES.premium.yearly, 9_999);
  assert.equal(GBP_PLAN_PRICES.family.monthly, 1_299);
  assert.equal(GBP_PLAN_PRICES.family.yearly, 12_999);

  assert.equal(formatMoney(getPriceMinorUnits('premium', 'monthly', 'GBP'), 'GBP'), '£9.99');
  assert.equal(formatMoney(getPriceMinorUnits('premium', 'yearly', 'GBP'), 'GBP'), '£99.99');
  assert.equal(formatMoney(getPriceMinorUnits('family', 'monthly', 'GBP'), 'GBP'), '£12.99');
  assert.equal(formatMoney(getPriceMinorUnits('family', 'yearly', 'GBP'), 'GBP'), '£129.99');
});

test('the savings quoted on the page are the savings the prices produce', () => {
  assert.equal(formatMoney(yearlySavingMinorUnits('premium', 'GBP'), 'GBP'), '£19.89');
  assert.equal(formatMoney(yearlySavingMinorUnits('family', 'GBP'), 'GBP'), '£25.89');
  assert.equal(yearlySavingPercent('family', 'GBP'), 17);
  assert.equal(yearlySavingMinorUnits('free', 'GBP'), null);
});

test('every other currency is a converted GBP price, never an old list price', () => {
  for (const planId of ['premium', 'family']) {
    const gbp = getPriceMinorUnits(planId, 'monthly', 'GBP');
    const usd = getPriceMinorUnits(planId, 'monthly', 'USD');
    assert.ok(usd > 0 && usd !== 4_900 && usd !== 2_900, `${planId} USD must be converted from GBP`);
    assert.ok(Math.abs(usd - gbp * 1.27) < 200, `${planId} USD must track the GBP price`);
    for (const code of ['USD', 'EUR', 'CAD', 'AUD']) {
      const yearly = getPriceMinorUnits(planId, 'yearly', code);
      assert.equal(yearly % 100, 99, `${planId} ${code} yearly must land on a .99 price point`);
    }
  }
});

test('the page carries three plans with the same parts each', () => {
  for (const hook of ['data-price', 'data-period', 'data-billing', 'data-save', 'data-plan-link']) {
    const count = page.split(`${hook}="`).length - 1;
    assert.equal(count, 3, `${hook} must appear once per plan`);
  }
  assert.equal((page.match(/class="pv-plan[ "]/g) || []).length, 3, 'three plan cards');
});

test('the comparison table answers every line of the approved table', () => {
  const rows = [
    'Monthly price', 'Yearly price', 'Annual savings', 'Learner profiles', 'Language Academy',
    'Mathematics Champions', 'Heritage Library', 'Reading and comprehension', 'Learning games',
    'Pronunciation practice', 'AI conversation', 'Advanced assessments', 'Progress tracking',
    'Parent dashboard', 'Family Tasks &amp; Rewards', 'Priority support', 'Live tutor classes',
  ];
  for (const row of rows) {
    assert.ok(page.includes(`>${row}</th>`), `the table must keep the "${row}" row`);
  }
  assert.equal((page.match(/<tr>/g) || []).length, rows.length + 1, 'one row per feature plus the header');
});

test('the hero shows the plan photo at every width', () => {
  const img = page.match(/<img class="pv-hero-photo"[^>]*>/)?.[0] || '';
  assert.ok(img, 'the hero carries the plan photo');
  assert.match(img, /src="\/assets\/aistudio\/v5-m-pricing_edcb14cf\.webp"/);
  assert.match(img, /srcset="[^"]*v5-m-pricing-800_5d985be2\.webp 800w[^"]*v5-m-pricing_edcb14cf\.webp 1600w"/,
    'a phone should not download the 1600px file');
  assert.match(img, /alt="[^"]{10,}"/, 'the photo needs real alt text, not a file name');
  assert.match(img, /width="1600" height="900"/, 'intrinsic size stops the page jumping as the photo loads');

  const rule = css.match(/\.pv-hero-photo \{[^}]*\}/)?.[0] || '';
  assert.match(rule, /aspect-ratio: 16 \/ 9/, 'one ratio keeps the phone crop identical to the desktop crop');
  assert.match(rule, /object-fit: cover/);
  assert.doesNotMatch(css, /\.pv-hero-photo[^,{]*\{[^}]*display:\s*none/, 'the photo must not be hidden at any width');
});

test('the comparison table prices all three plans, free included', () => {
  for (const key of ['free', 'premium', 'family']) {
    for (const part of ['monthly', 'yearly', 'saving']) {
      assert.ok(page.includes(`data-cell="${key}-${part}"`), `the table needs the ${key} ${part} cell`);
    }
  }
  const priceRows = page.split('\n').filter((line) => /Monthly price|Yearly price|Annual savings/.test(line));
  for (const row of priceRows) {
    assert.equal((row.match(/<td/g) || []).length, 3, `every plan gets a cell: ${row.slice(0, 60)}`);
  }
  assert.match(script, /for \(const planId of \['free', \.\.\.PAID_PLANS\]\)/,
    'the free column is priced by the same code as the paid ones');
});

test('the comparison table fits a phone instead of scrolling sideways', () => {
  const phone = css.slice(css.indexOf('@media (max-width: 640px)'));
  assert.match(phone, /\.pv-table \{[^}]*min-width: 0/, 'the table must fit the phone width');
  assert.match(phone, /\.pv-table \{[^}]*table-layout: fixed/, 'fixed columns keep the values whole');
  assert.doesNotMatch(phone, /min-width: 5[0-9]0px/, 'a 560px table would be clipped on a 390px screen');
  assert.doesNotMatch(phone, /\.pv-table tbody td \{[^}]*white-space: nowrap/, 'values wrap rather than run off the card');
});

test('the questions the plan asks are all answered', () => {
  const questions = [
    'Can I start for free?', 'How does yearly billing work?', 'Can my children learn together?',
    'Are live tutor lessons included?', 'How will international billing work?',
  ];
  for (const question of questions) {
    assert.ok(page.includes(`<summary>${question}</summary>`), `"${question}" needs an answer`);
  }
  assert.equal((page.match(/<details/g) || []).length, questions.length);
});

test('the phone layout keeps every part of the desktop card', () => {
  // The reported bug was a mobile layout that dropped the artwork and prices.
  const planRules = css.match(/\.pv-(?:plan|amount|period|billing|save|features|cta|table)[^{]*\{[^}]*\}/g) || [];
  assert.ok(planRules.length > 10, 'the plan styles must be found');
  for (const rule of planRules) {
    assert.doesNotMatch(rule, /display:\s*none|visibility:\s*hidden/, `this rule hides plan content: ${rule.slice(0, 80)}`);
  }
  assert.match(css, /@media \(max-width: 960px\)[\s\S]*\.pv-plans \{\s*grid-template-columns: minmax\(0, 1fr\)/,
    'the cards stack instead of being replaced');
  assert.doesNotMatch(css, /\.pv-plan[^,{]*\{[^}]*display:\s*block/, 'a stacked card keeps its flex column layout');
});

test('GBP leads the currency list and the page starts in it', () => {
  assert.match(script, /const DEFAULT_CURRENCY = 'GBP'/);
  assert.match(script, /sort\(\(a, b\) => \(a\.code === DEFAULT_CURRENCY/);
  assert.equal(BILLING_CATALOG.premium.name, 'Premium Learner');
  assert.equal(BILLING_CATALOG.family.name, 'Family Plus');
});

test('checkout is opened with the plan, period and currency the visitor chose', () => {
  assert.match(script, /url\.searchParams\.set\('plan', planId\)/);
  assert.match(script, /url\.searchParams\.set\('billing', state\.period\)/);
  assert.match(script, /url\.searchParams\.set\('currency', state\.currency\)/);
  assert.match(page, /href="\/payment\.html\?plan=premium&amp;billing=monthly&amp;currency=GBP"/);
});

test('no surface still tells visitors that every plan is free', () => {
  const surfaces = ['app.js', 'src/faqKnowledge.js', 'src/supportAssistantKnowledge.js'];
  for (const file of surfaces) {
    const text = readFileSync(path.join(root, file), 'utf8');
    assert.doesNotMatch(text, /All current learning plans are free/, `${file} still says every plan is free`);
    assert.doesNotMatch(text, /no paid plans at present/i, `${file} still says there are no paid plans`);
    assert.doesNotMatch(text, /\$0 USD/, `${file} still quotes a $0 USD plan price`);
  }
});

test('the app shell sends the plans and checkout routes to the standalone pages', () => {
  const app = readFileSync(path.join(root, 'app.js'), 'utf8');
  assert.match(app, /location\.page === 'pricing' \|\| location\.page === 'payment'/);
  assert.match(app, /'\/payment\.html' : '\/pricing\.html'/);
  assert.doesNotMatch(app, /renderPricing/);
});
