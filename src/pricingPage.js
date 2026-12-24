import {
  CURRENCIES,
  formatMoney,
  getCurrency,
  getPriceMinorUnits,
  yearlySavingMinorUnits,
  yearlySavingPercent,
} from './billingCatalog.js';
import './authDialogLoader.js';

// The plans are priced in GBP, so that is what a visitor sees first.
const DEFAULT_CURRENCY = 'GBP';
const STORAGE_KEY = 'idilewa-currency';
const PAID_PLANS = ['premium', 'family'];

const elements = {
  monthly: document.getElementById('pvMonthly'),
  yearly: document.getElementById('pvYearly'),
  currency: document.getElementById('pvCurrency'),
  toggleNote: document.getElementById('pvToggleNote'),
  chargeNote: document.getElementById('pvChargeNote'),
};

const state = {
  currency: DEFAULT_CURRENCY,
  period: new URLSearchParams(window.location.search).get('billing') === 'yearly' ? 'yearly' : 'monthly',
};

function readStoredCurrency() {
  const fromUrl = getCurrency(new URLSearchParams(window.location.search).get('currency') || '');
  if (fromUrl) return fromUrl.code;
  try {
    const stored = getCurrency(window.localStorage.getItem(STORAGE_KEY) || '');
    if (stored) return stored.code;
  } catch {
    // Storage can be blocked; the default still works.
  }
  return DEFAULT_CURRENCY;
}

function currencyOptions() {
  // GBP leads the list because it is the currency the plans are sold in.
  return [...CURRENCIES].sort((a, b) => (a.code === DEFAULT_CURRENCY ? -1 : b.code === DEFAULT_CURRENCY ? 1 : 0));
}

function renderCurrencySelect() {
  if (!elements.currency) return;
  elements.currency.replaceChildren(...currencyOptions().map((item) => {
    const option = new Option(`${item.code} · ${item.name}`, item.code);
    option.selected = item.code === state.currency;
    return option;
  }));
}

function priceText(planId, period) {
  const amount = getPriceMinorUnits(planId, period, state.currency);
  if (amount === null) return '';
  const text = formatMoney(amount, state.currency);
  // A zero price reads as "£0.00" on the card, not "£0".
  const meta = getCurrency(state.currency);
  return amount === 0 && meta && !meta.zeroDecimal ? `${text}.00` : text;
}

function renderPlans() {
  document.querySelectorAll('[data-price]').forEach((node) => {
    node.textContent = priceText(node.dataset.price, state.period);
  });

  document.querySelectorAll('[data-period]').forEach((node) => {
    const planId = node.dataset.period;
    if (planId === 'free') {
      node.textContent = 'No subscription required';
      return;
    }
    node.textContent = state.period === 'yearly' ? '/ year' : '/ month';
  });

  document.querySelectorAll('[data-billing]').forEach((node) => {
    const planId = node.dataset.billing;
    if (planId === 'free') {
      node.textContent = 'No card needed';
      return;
    }
    node.textContent = state.period === 'yearly' ? 'Billed yearly' : 'Billed monthly';
  });

  document.querySelectorAll('[data-save]').forEach((node) => {
    const planId = node.dataset.save;
    const saving = planId === 'free' ? null : yearlySavingMinorUnits(planId, state.currency);
    if (saving === null || saving <= 0) {
      node.hidden = true;
      node.textContent = '';
      return;
    }
    node.hidden = false;
    node.textContent = state.period === 'yearly'
      ? `You save ${formatMoney(saving, state.currency)} a year`
      : `Save ${formatMoney(saving, state.currency)} per year with yearly billing`;
  });
}

function renderComparison() {
  const set = (key, value) => {
    document.querySelectorAll(`[data-cell="${key}"]`).forEach((node) => {
      node.textContent = value;
    });
  };

  for (const planId of ['free', ...PAID_PLANS]) {
    set(`${planId}-monthly`, priceText(planId, 'monthly'));
    set(`${planId}-yearly`, priceText(planId, 'yearly'));
    const saving = yearlySavingMinorUnits(planId, state.currency);
    set(`${planId}-saving`, saving === null ? '—' : formatMoney(saving, state.currency));
  }
}

function renderToggle() {
  const paid = elements.monthly && elements.yearly;
  if (!paid) return;
  const yearly = state.period === 'yearly';
  elements.monthly.classList.toggle('is-active', !yearly);
  elements.yearly.classList.toggle('is-active', yearly);
  elements.monthly.setAttribute('aria-pressed', String(!yearly));
  elements.yearly.setAttribute('aria-pressed', String(yearly));
}

function renderToggleNote() {
  if (!elements.toggleNote) return;
  const savings = PAID_PLANS
    .map((planId) => ({ amount: yearlySavingMinorUnits(planId, state.currency), percent: yearlySavingPercent(planId, state.currency) }))
    .filter((entry) => entry.amount !== null && entry.amount > 0)
    .sort((a, b) => b.amount - a.amount);
  if (!savings.length) {
    elements.toggleNote.textContent = 'Yearly billing available';
    return;
  }
  elements.toggleNote.textContent = `Save up to ${formatMoney(savings[0].amount, state.currency)}/year (about ${savings[0].percent}%)`;
}

function renderLinks() {
  document.querySelectorAll('[data-plan-link]').forEach((link) => {
    const planId = link.dataset.planLink;
    const base = planId === 'free' ? '/kids-signup.html' : '/payment.html';
    const url = new URL(base, window.location.origin);
    url.searchParams.set('plan', planId);
    url.searchParams.set('billing', state.period);
    url.searchParams.set('currency', state.currency);
    link.href = `${url.pathname}${url.search}`;
  });
}

function renderChargeNote() {
  if (!elements.chargeNote) return;
  const meta = getCurrency(state.currency);
  const chargedElsewhere = meta && meta.chargeCurrency !== meta.code;
  elements.chargeNote.hidden = !chargedElsewhere;
  elements.chargeNote.textContent = chargedElsewhere
    ? `${meta.code} prices are indicative. Card payments are charged in ${meta.chargeCurrency} at the plan price.`
    : '';
}

function render() {
  renderToggle();
  renderPlans();
  renderComparison();
  renderToggleNote();
  renderLinks();
  renderChargeNote();
}

function syncUrl() {
  const url = new URL(window.location.href);
  url.searchParams.set('currency', state.currency);
  url.searchParams.set('billing', state.period);
  window.history.replaceState(null, '', url);
}

function setPeriod(period) {
  if (period !== 'monthly' && period !== 'yearly') return;
  state.period = period;
  render();
  syncUrl();
}

function setCurrency(code) {
  const meta = getCurrency(code);
  if (!meta) return;
  state.currency = meta.code;
  if (elements.currency) elements.currency.value = state.currency;
  try {
    window.localStorage.setItem(STORAGE_KEY, state.currency);
  } catch {
    // Storage can be blocked; the page still shows the chosen prices.
  }
  render();
  syncUrl();
}

elements.monthly?.addEventListener('click', () => setPeriod('monthly'));
elements.yearly?.addEventListener('click', () => setPeriod('yearly'));
elements.currency?.addEventListener('change', () => setCurrency(elements.currency.value));

state.currency = readStoredCurrency();
renderCurrencySelect();
render();
