import { CURRENCIES, formatMoney, getCurrency } from './billingCatalog.js';
import './authDialogLoader.js';
import { getCurrentUser, getSessionAccessToken, restoreAuthSession } from './supabaseClient.js';
import { isStripeCheckoutConfigured, mountStripeCheckout } from './stripeCheckout.js';

const initialParams = new URLSearchParams(window.location.search);
const CURRENCY_STORAGE_KEY = 'idilewa-currency';
let plan = initialParams.get('plan') || '';
let billingPeriod = initialParams.get('billing') || '';
let currency = (initialParams.get('currency') || '').toUpperCase();
if (!getCurrency(currency)) {
  try {
    const stored = getCurrency(window.localStorage.getItem(CURRENCY_STORAGE_KEY) || '');
    currency = stored ? stored.code : 'USD';
  } catch {
    currency = 'USD';
  }
}
const status = document.getElementById('payStatus');
const verifyPaymentButton = document.getElementById('verifyPaymentBtn');
const retryCheckoutButton = document.getElementById('retryCheckoutBtn');
const checkoutLoading = document.getElementById('checkoutLoading');
const checkoutError = document.getElementById('checkoutError');
const checkoutErrorMessage = document.getElementById('checkoutErrorMessage');
const checkoutContent = document.getElementById('checkoutContent');
const headerAuthLinks = document.getElementById('authLinks');
const parentAuthLinks = document.getElementById('parentAuthLinks');
const planSelect = document.getElementById('planSelect');
const billingSelect = document.getElementById('billingSelect');
const currencySelect = document.getElementById('currencySelect');
const chargeNote = document.getElementById('chargeNote');
const stripeCheckout = document.getElementById('stripeCheckout');
const stripePaymentMount = document.getElementById('stripePaymentMount');
const paymentMethodPanel = document.getElementById('paymentMethodPanel');
const paymentMethodTabs = document.getElementById('paymentMethodTabs');
const stripeCheckoutTitle = document.getElementById('stripeCheckoutTitle');
const stripeCheckoutPlaceholder = document.getElementById('stripeCheckoutPlaceholder');

const PAYMENT_METHODS = {
  card: { title: 'Card Details' },
  link: { title: 'Stripe to Stripe' },
  bank: { title: 'Bank Transfer' },
  other: { title: 'Other Payment Methods' },
};
const GUEST_MESSAGE = 'Sign in to your parent account, or create one, to pay.';
const BANK_CURRENCY_MESSAGE = 'Bank transfer works with USD payments only. Change the currency to USD, or pick Card or Stripe.';

let quote;
let paymentMethod = 'card';
let parentReady = false;
let submitting = false;
let checkoutComplete = false;
let checkoutCreated = false;
let stripeMounted = false;
let initializationAttempt = 0;
let paymentSessionId = '';
let unmountStripeCheckout;

if (currencySelect) {
  currencySelect.replaceChildren(...CURRENCIES.map((item) => {
    const option = new Option(`${item.code} · ${item.name}`, item.code);
    option.selected = item.code === currency;
    return option;
  }));
}

function showStatus(message, kind = '', action = '') {
  status.textContent = message;
  status.classList.toggle('is-error', kind === 'error');
  verifyPaymentButton.hidden = action !== 'verify';
}

function setCardNotice(message) {
  if (!stripeCheckoutPlaceholder) return;
  stripeCheckoutPlaceholder.textContent = message || '';
  stripeCheckoutPlaceholder.hidden = !message;
}

function showPreparationError(error) {
  checkoutLoading.hidden = true;
  checkoutContent.hidden = true;
  checkoutError.hidden = false;
  checkoutErrorMessage.textContent = error instanceof Error
    ? error.message
    : 'Checkout could not be prepared. Check your connection and try again.';
}

async function readJson(response) {
  if (!response.headers.get('content-type')?.includes('application/json')) {
    throw new Error(response.ok
      ? 'The secure checkout service returned an unexpected response.'
      : 'Secure checkout could not be reached. Please try again.');
  }
  try {
    return await response.json();
  } catch (error) {
    throw new Error('The Secure Checkout Service Returned An Unreadable Response. Please Try Again.', { cause: error });
  }
}

async function loadQuote() {
  if (!['premium', 'family'].includes(plan) || !['monthly', 'yearly'].includes(billingPeriod)) {
    throw new Error('Choose A Valid Paid Plan And Billing Cycle From The Pricing Page.');
  }
  if (!getCurrency(currency)) currency = 'USD';
  const response = await fetch(`/api/payments/quote?plan=${encodeURIComponent(plan)}&billing=${encodeURIComponent(billingPeriod)}&currency=${encodeURIComponent(currency)}`, {
    headers: { Accept: 'application/json' },
    cache: 'no-store',
  });
  const result = await readJson(response);
  if (!response.ok) throw new Error(result?.error || 'The selected plan could not be confirmed.');
  if (result?.planId !== plan || result?.billingPeriod !== billingPeriod
    || !Number.isSafeInteger(result?.amountMinorUnits) || result.amountMinorUnits <= 0
    || !getCurrency(result.currency)
    || !getCurrency(result.chargeCurrency)
    || !Number.isSafeInteger(result?.chargeAmountMinorUnits) || result.chargeAmountMinorUnits <= 0) {
    throw new Error('The Server Returned An Invalid Subscription Quote.');
  }

  quote = result;
  currency = result.currency;
  planSelect.value = plan;
  billingSelect.value = billingPeriod;
  if (currencySelect) currencySelect.value = currency;
  try {
    window.localStorage.setItem(CURRENCY_STORAGE_KEY, currency);
  } catch {
    // Storage can be blocked; the URL still keeps the choice.
  }
  const price = formatMoney(result.amountMinorUnits, result.currency);
  document.getElementById('planName').textContent = result.planName;
  document.getElementById('billingText').textContent = billingPeriod === 'yearly' ? '/ year' : '/ month';
  const profileLabel = result.profileLimitLabel || (result.profileLimit === null ? 'Unlimited' : String(result.profileLimit));
  document.getElementById('profiles').textContent = profileLabel === 'Unlimited'
    ? 'Unlimited child profiles'
    : `Up to ${profileLabel} child profiles`;
  document.getElementById('summaryPrice').textContent = price;
  document.getElementById('total').textContent = price;
  if (chargeNote) {
    const chargedAmount = formatMoney(result.chargeAmountMinorUnits, result.chargeCurrency);
    chargeNote.hidden = result.chargeCurrency === result.currency;
    chargeNote.textContent = result.chargeCurrency === result.currency
      ? ''
      : `Stripe charges your card in ${result.chargeCurrency}: ${chargedAmount}. Naira payments are converted at checkout.`;
  }
}

function updateCheckoutUrl() {
  const url = new URL(window.location.href);
  url.searchParams.set('plan', plan);
  url.searchParams.set('billing', billingPeriod);
  url.searchParams.set('currency', currency);
  window.history.replaceState(null, '', url);
}

function bankTransferAvailable() {
  return quote?.chargeCurrency === 'USD';
}

function clearStripeForm() {
  unmountStripeCheckout?.();
  unmountStripeCheckout = undefined;
  stripeMounted = false;
  checkoutCreated = false;
  setCardNotice('');
}

function applyPaymentMethod() {
  const copy = PAYMENT_METHODS[paymentMethod] || PAYMENT_METHODS.card;
  for (const tab of paymentMethodTabs.querySelectorAll('[data-payment-method]')) {
    const selected = tab.dataset.paymentMethod === paymentMethod;
    tab.classList.toggle('is-selected', selected);
    tab.setAttribute('aria-checked', String(selected));
    tab.disabled = submitting || checkoutComplete;
  }
  stripeCheckoutTitle.textContent = copy.title;
}

function currentMethodNotice() {
  if (!parentReady) return GUEST_MESSAGE;
  if (paymentMethod === 'bank' && !bankTransferAvailable()) return BANK_CURRENCY_MESSAGE;
  return '';
}

async function refreshQuote() {
  const previousPlan = plan;
  const previousBillingPeriod = billingPeriod;
  const previousCurrency = currency;
  plan = planSelect.value;
  billingPeriod = billingSelect.value;
  if (currencySelect) currency = currencySelect.value;
  planSelect.disabled = true;
  billingSelect.disabled = true;
  if (currencySelect) currencySelect.disabled = true;
  try {
    await loadQuote();
    updateCheckoutUrl();
    showStatus('');
    if (checkoutComplete) {
      applyPaymentMethod();
      return;
    }
    if (parentReady) {
      clearStripeForm();
      applyPaymentMethod();
      const notice = currentMethodNotice();
      if (notice) {
        setCardNotice(notice);
      } else {
        void startCheckout({ auto: true });
      }
    } else {
      applyPaymentMethod();
    }
  } catch (error) {
    plan = previousPlan;
    billingPeriod = previousBillingPeriod;
    currency = previousCurrency;
    planSelect.value = previousPlan;
    billingSelect.value = previousBillingPeriod;
    if (currencySelect) currencySelect.value = previousCurrency;
    showStatus(error instanceof Error ? error.message : 'The selected price could not be refreshed.', 'error');
  } finally {
    planSelect.disabled = checkoutComplete;
    billingSelect.disabled = checkoutComplete;
    if (currencySelect) currencySelect.disabled = checkoutComplete;
    applyPaymentMethod();
  }
}

function selectPaymentMethod(method) {
  if (!PAYMENT_METHODS[method] || submitting || checkoutComplete) return;
  if (method === paymentMethod && (checkoutCreated || stripeMounted)) return;
  paymentMethod = method;
  showStatus('');
  clearStripeForm();
  applyPaymentMethod();
  if (!parentReady) {
    setCardNotice(GUEST_MESSAGE);
    return;
  }
  const notice = currentMethodNotice();
  if (notice) {
    setCardNotice(notice);
    showStatus(notice, 'error');
    return;
  }
  if (paymentMethod !== 'card' || !stripeMounted) void startCheckout();
}

async function verifyReturn(sessionId) {
  showStatus('Verifying your payment with Stripe…');
  const token = await getSessionAccessToken();
  const response = await fetch('/api/payments/verify', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ sessionId }),
    cache: 'no-store',
  });
  const result = await readJson(response);
  if (!response.ok) throw new Error(result?.error || 'Stripe could not verify this payment.');
  if (result.status === 'paid') {
    checkoutComplete = true;
    stripeCheckout.hidden = true;
    planSelect.disabled = true;
    billingSelect.disabled = true;
    if (currencySelect) currencySelect.disabled = true;
    const message = result.zoomSessionConfirmed
      ? result.receiptSent
        ? 'Payment and session confirmed. Check your inbox for the Zoom details.'
        : 'Payment and session confirmed, but the email could not be delivered. Please contact support.'
      : 'Payment confirmed. Your subscription is active.';
    showStatus(message);
    const link = document.createElement('a');
    link.href = '/parents.html#/parent-dashboard';
    link.textContent = 'Open Family Dashboard';
    status.append(document.createTextNode(' '), link);
    applyPaymentMethod();
    return 'paid';
  }

  showStatus('Stripe is still processing your payment. Your subscription activates only after Stripe confirms payment.', '', 'verify');
  return 'pending';
}

async function startCheckout() {
  if (submitting || checkoutComplete || !quote) return;
  if (getCurrentUser()?.role !== 'parent') return;
  const requestedMethod = paymentMethod;
  if (requestedMethod === 'bank' && !bankTransferAvailable()) {
    const message = BANK_CURRENCY_MESSAGE;
    setCardNotice(message);
    showStatus(message, 'error');
    return;
  }

  submitting = true;
  applyPaymentMethod();
  setCardNotice('Preparing secure payment form…');
  showStatus('');
  try {
    const token = await getSessionAccessToken();
    const response = await fetch('/api/payments/checkout', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        plan,
        billingPeriod,
        currency,
        paymentMethod: requestedMethod,
      }),
      cache: 'no-store',
    });
    const result = await readJson(response);
    if (!response.ok) throw new Error(result?.error || 'Secure checkout could not be started.');
    if (typeof result.clientSecret !== 'string' || typeof result.sessionId !== 'string') {
      throw new Error('The Secure Payment Form Could Not Be Prepared. Please Try Again.');
    }
    if (requestedMethod !== paymentMethod) return;

    checkoutCreated = true;
    paymentSessionId = result.sessionId;
    stripeCheckout.hidden = false;
    unmountStripeCheckout?.();
    unmountStripeCheckout = undefined;
    stripeMounted = false;
    setCardNotice('');
    unmountStripeCheckout = await mountStripeCheckout(stripePaymentMount, {
      clientSecret: result.clientSecret,
      sessionId: result.sessionId,
      method: requestedMethod,
      amount: formatMoney(quote.chargeAmountMinorUnits, quote.chargeCurrency),
      onComplete: () => verifyReturn(result.sessionId),
      onError: (message) => showStatus(message, 'error', 'verify'),
    });
    stripeMounted = true;
  } catch (error) {
    checkoutCreated = false;
    const message = error instanceof Error ? error.message : 'Secure checkout could not be started. Please try again.';
    setCardNotice(message);
    showStatus(message, 'error');
  } finally {
    submitting = false;
    applyPaymentMethod();
  }
}

async function initialize() {
  const attempt = ++initializationAttempt;
  const checkoutState = initialParams.get('checkout');
  const sessionId = initialParams.get('session_id');
  checkoutLoading.hidden = false;
  checkoutError.hidden = true;
  checkoutContent.hidden = true;
  paymentMethodPanel.hidden = true;
  stripeCheckout.hidden = false;
  setCardNotice('Preparing secure payment…');
  verifyPaymentButton.hidden = true;
  parentAuthLinks.hidden = true;
  showStatus('');
  parentReady = false;
  checkoutComplete = false;
  checkoutCreated = false;
  stripeMounted = false;
  unmountStripeCheckout?.();
  unmountStripeCheckout = undefined;
  paymentSessionId = sessionId || '';
  applyPaymentMethod();

  try {
    if (!(await isStripeCheckoutConfigured()) && !(checkoutState === 'success' && sessionId)) {
      throw new Error('Secure Payment Is Not Ready Yet. Please Try Again In A Moment Or Contact Support.');
    }
    await loadQuote();
    const restoredUser = await restoreAuthSession();
    if (attempt !== initializationAttempt) return;
    const user = restoredUser || getCurrentUser();
    const isParent = user?.role === 'parent';
    parentReady = isParent;
    headerAuthLinks.hidden = isParent;

    checkoutLoading.hidden = true;
    checkoutContent.hidden = false;
    paymentMethodPanel.hidden = false;

    if (checkoutState === 'success' && sessionId) {
      if (!isParent) {
        setCardNotice('Sign in to your parent account to confirm this payment.');
        parentAuthLinks.hidden = false;
        applyPaymentMethod();
        return;
      }
      setCardNotice('');
      applyPaymentMethod();
      await verifyReturn(sessionId);
      return;
    }

    if (!isParent) {
      setCardNotice(GUEST_MESSAGE);
      parentAuthLinks.hidden = false;
      applyPaymentMethod();
      return;
    }

    if (checkoutState === 'cancelled') {
      showStatus('Payment was cancelled. No subscription was activated.');
    }
    applyPaymentMethod();
    const notice = currentMethodNotice();
    if (notice) {
      setCardNotice(notice);
    } else {
      setCardNotice('');
      void startCheckout();
    }
  } catch (error) {
    if (attempt !== initializationAttempt) return;
    showPreparationError(error);
  }
}

planSelect.addEventListener('change', () => void refreshQuote());
billingSelect.addEventListener('change', () => void refreshQuote());
currencySelect?.addEventListener('change', () => void refreshQuote());
retryCheckoutButton.addEventListener('click', () => void initialize());

verifyPaymentButton.addEventListener('click', async () => {
  if (!paymentSessionId) return;
  verifyPaymentButton.disabled = true;
  verifyPaymentButton.textContent = 'Checking With Stripe…';
  try {
    await verifyReturn(paymentSessionId);
  } catch (error) {
    showStatus(error instanceof Error ? error.message : 'Payment status could not be checked. Try again.', 'error', 'verify');
  } finally {
    verifyPaymentButton.disabled = false;
    verifyPaymentButton.textContent = 'Check Payment Status';
  }
});

paymentMethodTabs?.addEventListener('click', (event) => {
  const tab = event.target.closest('[data-payment-method]');
  if (!tab || tab.disabled) return;
  selectPaymentMethod(tab.dataset.paymentMethod);
});

void initialize();
