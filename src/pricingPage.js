import { BILLING_CATALOG, CURRENCIES, formatMoney, getCurrency, getPriceMinorUnits } from './billingCatalog.js';
import './authDialogLoader.js';

const periods = {
  monthly: { label: 'month', button: document.getElementById('monthly') },
  yearly: { label: 'year', button: document.getElementById('yearly') },
};
const currencySelect = document.getElementById('currencySelect');
const CURRENCY_STORAGE_KEY = 'idilewa-currency';
let currency = 'USD';

function readInitialCurrency() {
  const fromUrl = new URLSearchParams(window.location.search).get('currency');
  let stored = '';
  try {
    stored = window.localStorage.getItem(CURRENCY_STORAGE_KEY) || '';
  } catch {
    stored = '';
  }
  const candidates = [fromUrl, stored];
  for (const candidate of candidates) {
    const match = getCurrency(candidate || '');
    if (match) return match.code;
  }
  return 'USD';
}

function renderCurrencyOptions() {
  if (!currencySelect) return;
  currencySelect.replaceChildren(...CURRENCIES.map((item) => {
    const option = new Option(`${item.code} · ${item.name}`, item.code);
    option.selected = item.code === currency;
    return option;
  }));
}

function planPrice(planId, period) {
  if (planId === 'free') return formatMoney(0, currency);
  const amount = getPriceMinorUnits(planId, period, currency);
  return amount === null ? '' : formatMoney(amount, currency);
}

function setBillingPeriod(period) {
  const selected = periods[period];
  if (!selected) return;

  for (const [key, config] of Object.entries(periods)) {
    const active = key === period;
    config.button.classList.toggle('active', active);
    config.button.setAttribute('aria-pressed', String(active));
  }

  document.querySelectorAll('.price[data-plan]').forEach((element) => {
    const plan = BILLING_CATALOG[element.dataset.plan];
    if (!plan) return;
    element.replaceChildren(document.createTextNode(planPrice(plan.id, period)));
    const suffix = document.createElement('small');
    suffix.textContent = `/ ${selected.label}`;
    element.append(' ', suffix);
  });

  document.querySelectorAll('.plan-link[data-plan]').forEach((link) => {
    const destination = new URL('/payment.html', window.location.origin);
    destination.searchParams.set('plan', link.dataset.plan);
    destination.searchParams.set('billing', period);
    destination.searchParams.set('currency', currency);
    link.href = `${destination.pathname}${destination.search}`;
  });

  const freeLink = document.querySelector('.card .btn[href^="/kids-signup"]');
  if (freeLink) {
    const destination = new URL('/kids-signup.html', window.location.origin);
    destination.searchParams.set('plan', 'free');
    destination.searchParams.set('billing', period);
    destination.searchParams.set('currency', currency);
    freeLink.href = `${destination.pathname}${destination.search}`;
  }
}

function currentPeriod() {
  return periods.yearly.button.getAttribute('aria-pressed') === 'true' ? 'yearly' : 'monthly';
}

function setCurrency(code) {
  const match = getCurrency(code);
  if (!match) return;
  currency = match.code;
  if (currencySelect) currencySelect.value = currency;
  try {
    window.localStorage.setItem(CURRENCY_STORAGE_KEY, currency);
  } catch {
    // Storage can be blocked; the page still shows the chosen prices.
  }
  const url = new URL(window.location.href);
  url.searchParams.set('currency', currency);
  window.history.replaceState(null, '', url);
  setBillingPeriod(currentPeriod());
  const note = document.getElementById('currencyChargeNote');
  if (note) {
    note.hidden = match.chargeCurrency === match.code;
    note.textContent = match.chargeCurrency === match.code
      ? ''
      : `Card payments in Nigerian naira are charged in US dollars at the current plan price.`;
  }
}

periods.monthly.button.addEventListener('click', () => setBillingPeriod('monthly'));
periods.yearly.button.addEventListener('click', () => setBillingPeriod('yearly'));
currencySelect?.addEventListener('change', () => setCurrency(currencySelect.value));

currency = readInitialCurrency();
renderCurrencyOptions();
setBillingPeriod(new URLSearchParams(window.location.search).get('billing') === 'yearly' ? 'yearly' : 'monthly');
setCurrency(currency);

function initPricingTheme() {
  const tabs = document.getElementById('pricingTierTabs');
  if (!tabs) return;
  const buttons = Array.from(tabs.querySelectorAll('[data-tier]'));
  const cards = Array.from(document.querySelectorAll('.plans .card'));

  function applyTier(tier) {
    const selected = tier === 'family' ? 'family' : 'premium';
    document.body.dataset.pricingTier = selected;
    buttons.forEach((button) => {
      const active = button.dataset.tier === selected;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-selected', String(active));
      button.tabIndex = active ? 0 : -1;
    });
    cards.forEach((card) => {
      const link = card.querySelector('.plan-link[data-plan]');
      const plan = link?.dataset.plan || card.querySelector('.price[data-plan]')?.dataset.plan;
      card.classList.toggle('is-tier-focus', plan === selected);
    });
  }

  buttons.forEach((button) => {
    button.addEventListener('click', () => applyTier(button.dataset.tier));
  });

  applyTier('premium');
}

initPricingTheme();
