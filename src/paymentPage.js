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
const form = document.getElementById('payForm');
const payButton = document.getElementById('payBtn');
const status = document.getElementById('payStatus');
const verifyPaymentButton = document.getElementById('verifyPaymentBtn');
const retryBookingButton = document.getElementById('retryBookingBtn');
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
const parentNameInput = document.getElementById('parentName');
const parentEmailInput = document.getElementById('parentEmail');
const parentPhoneInput = document.getElementById('parentPhone');
const contactFields = document.getElementById('contactFields');
const learnerSelect = document.getElementById('learnerSelect');
const sessionBooking = document.getElementById('sessionBooking');
const sessionDateSelect = document.getElementById('sessionDateSelect');
const sessionTimeSelect = document.getElementById('sessionTimeSelect');
const sessionTimezoneHelp = document.getElementById('sessionTimezoneHelp');
const stripeCheckout = document.getElementById('stripeCheckout');
const stripePaymentMount = document.getElementById('stripePaymentMount');
const paymentMethodPanel = document.getElementById('paymentMethodPanel');
const paymentMethodTabs = document.getElementById('paymentMethodTabs');
const paymentMethodNote = document.getElementById('paymentMethodNote');
const payByBankButton = document.getElementById('payByBankBtn');
const stripeCheckoutTitle = document.getElementById('stripeCheckoutTitle');
const stripeCheckoutPlaceholder = document.getElementById('stripeCheckoutPlaceholder');
const PAYMENT_METHODS = {
  card: { title: 'Card Details', note: 'Pay with Visa, Mastercard or American Express.' },
  link: { title: 'Stripe to Stripe', note: 'Pay with Stripe Link. Stripe saves your details for faster checkout.' },
  bank: { title: 'Bank Transfer', note: 'Pay from a US bank account. Bank transfer needs a USD payment.' },
  other: { title: 'Other Payment Methods', note: 'Choose another method Stripe offers, such as Link or a US bank account.' },
};
let quote;
let paymentMethod = 'card';
let sessionReady = false;
let bookingOptionsReady = false;
let submitting = false;
let checkoutComplete = false;
let checkoutCreated = false;
let initializationAttempt = 0;
let paymentSessionId = '';
let linkedLearnerCount;
let unmountStripeCheckout;
let slotsByDate = new Map();

if (currencySelect) {
  currencySelect.replaceChildren(...CURRENCIES.map((item) => {
    const option = new Option(`${item.code} · ${item.name}`, item.code);
    option.selected = item.code === currency;
    return option;
  }));
}
const localDateFormatter = new Intl.DateTimeFormat('en-CA', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
const localDateLabelFormatter = new Intl.DateTimeFormat(undefined, {
  weekday: 'long',
  month: 'short',
  day: 'numeric',
});
const localTimeLabelFormatter = new Intl.DateTimeFormat(undefined, {
  hour: 'numeric',
  minute: '2-digit',
  timeZoneName: 'short',
});

function showStatus(message, kind = '', action = '') {
  status.textContent = message;
  status.classList.toggle('is-error', kind === 'error');
  verifyPaymentButton.hidden = action !== 'verify';
  retryBookingButton.hidden = action !== 'booking';
}

function addFamilyDashboardLink() {
  const link = document.createElement('a');
  link.href = '/parents.html#/parent-dashboard';
  link.textContent = 'Open family dashboard';
  status.append(document.createTextNode(' '), link);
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
    throw new Error('The secure checkout service returned an unreadable response. Please try again.', { cause: error });
  }
}

async function loadQuote() {
  if (!['premium', 'family'].includes(plan) || !['monthly', 'yearly'].includes(billingPeriod)) {
    throw new Error('Choose a valid paid plan and billing cycle from the pricing page.');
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
    throw new Error('The server returned an invalid subscription quote.');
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
  document.getElementById('profiles').textContent = linkedLearnerCount === undefined
    ? `Up to ${result.profileLimit} child profiles`
    : `${linkedLearnerCount} linked; up to ${result.profileLimit} included`;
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
  payButton.disabled = true;
  try {
    await loadQuote();
    updateCheckoutUrl();
    showStatus('');
  } catch (error) {
    plan = previousPlan;
    billingPeriod = previousBillingPeriod;
    currency = previousCurrency;
    planSelect.value = previousPlan;
    billingSelect.value = previousBillingPeriod;
    if (currencySelect) currencySelect.value = previousCurrency;
    showStatus(error instanceof Error ? error.message : 'The selected price could not be refreshed.', 'error');
  } finally {
    planSelect.disabled = checkoutCreated || checkoutComplete;
    billingSelect.disabled = checkoutCreated || checkoutComplete;
    if (currencySelect) currencySelect.disabled = checkoutCreated || checkoutComplete;
    updatePayButton();
  }
}

function contactFieldsAreValid() {
  return [parentNameInput, parentEmailInput, parentPhoneInput].every((input) => (
    input.value.trim().length > 0 && input.checkValidity()
  ));
}

function applyPaymentMethod() {
  const copy = PAYMENT_METHODS[paymentMethod] || PAYMENT_METHODS.card;
  for (const tab of paymentMethodTabs.querySelectorAll('[data-payment-method]')) {
    const selected = tab.dataset.paymentMethod === paymentMethod;
    tab.classList.toggle('is-selected', selected);
    tab.setAttribute('aria-checked', String(selected));
  }
  const bankTab = paymentMethodTabs.querySelector('[data-payment-method="bank"]');
  const bankAvailable = quote?.chargeCurrency === 'USD';
  if (bankTab) {
    bankTab.disabled = !bankAvailable;
    bankTab.title = bankAvailable ? '' : 'Bank transfer is available for USD payments only.';
  }
  stripeCheckoutTitle.textContent = copy.title;
  paymentMethodNote.textContent = copy.note;
  payByBankButton.disabled = !bankAvailable || submitting;
}

function selectPaymentMethod(method) {
  if (!PAYMENT_METHODS[method] || method === paymentMethod) return;
  if (method === 'bank' && quote?.chargeCurrency !== 'USD') return;
  paymentMethod = method;
  applyPaymentMethod();
  if (checkoutCreated && !checkoutComplete) void startCheckout();
}

function updatePayButton() {
  const isParent = getCurrentUser()?.role === 'parent';
  payButton.disabled = !quote
    || !sessionReady
    || !bookingOptionsReady
    || !isParent
    || !contactFieldsAreValid()
    || !learnerSelect.value
    || !sessionTimeSelect.value
    || submitting
    || checkoutCreated
    || checkoutComplete;
}

function localDateKey(startAt) {
  return localDateFormatter.format(new Date(startAt));
}

function renderSessionTimes() {
  const slots = slotsByDate.get(sessionDateSelect.value) || [];
  sessionTimeSelect.replaceChildren(new Option('Choose a start time', ''));
  for (const startAt of slots) {
    sessionTimeSelect.add(new Option(localTimeLabelFormatter.format(new Date(startAt)), startAt));
  }
  sessionTimeSelect.disabled = slots.length === 0;
  updatePayButton();
}

async function loadBookingOptions() {
  bookingOptionsReady = false;
  updatePayButton();
  const token = await getSessionAccessToken();
  const response = await fetch('/api/payments/booking-options', {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
    },
    cache: 'no-store',
  });
  const result = await readJson(response);
  if (!response.ok) throw new Error(result?.error || 'Available session times could not be loaded.');
  if (!Array.isArray(result?.learners) || !Array.isArray(result?.slots)
    || result.timezone !== 'Africa/Lagos'
    || result.durationMinutes !== 60) {
    throw new Error('The server returned invalid session booking options.');
  }

  learnerSelect.replaceChildren(new Option(
    result.learners.length ? 'Choose a linked learner' : 'No linked learners found',
    '',
  ));
  for (const learner of result.learners) {
    if (typeof learner.id !== 'string' || typeof learner.name !== 'string') continue;
    learnerSelect.add(new Option(learner.name, learner.id));
  }
  learnerSelect.disabled = result.learners.length === 0;
  linkedLearnerCount = learnerSelect.options.length - 1;
  document.getElementById('profiles').textContent = `${linkedLearnerCount} linked; up to ${quote.profileLimit} included`;

  slotsByDate = new Map();
  for (const startAt of result.slots) {
    if (typeof startAt !== 'string' || !Number.isFinite(Date.parse(startAt))) continue;
    const key = localDateKey(startAt);
    if (!slotsByDate.has(key)) slotsByDate.set(key, []);
    slotsByDate.get(key).push(startAt);
  }

  const datePrompt = slotsByDate.size ? 'Choose a date' : 'No available times';
  sessionDateSelect.replaceChildren(new Option(datePrompt, ''));
  for (const [key, slots] of slotsByDate) {
    sessionDateSelect.add(new Option(localDateLabelFormatter.format(new Date(slots[0])), key));
  }
  sessionDateSelect.disabled = slotsByDate.size === 0;
  sessionTimeSelect.replaceChildren(new Option('Choose a date first', ''));
  sessionTimeSelect.disabled = true;
  sessionTimezoneHelp.textContent = `Times shown in ${result.displayTimezone || 'your local time zone'}. Tutors are in Africa/Lagos; sessions last 60 minutes and require at least 24 hours’ notice.`;
  bookingOptionsReady = true;
  updatePayButton();
  return { learnerCount: linkedLearnerCount, slotCount: slotsByDate.size };
}

function showParentContact(user) {
  parentNameInput.value = user?.name || '';
  parentEmailInput.value = user?.email || '';
  parentPhoneInput.value = user?.phone || '';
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
    form.hidden = true;
    planSelect.disabled = true;
    billingSelect.disabled = true;
    const message = result.zoomSessionConfirmed
      ? result.receiptSent
        ? 'Payment and session confirmed. Check your inbox for the Zoom details.'
        : 'Payment and session confirmed, but the email could not be delivered. Please contact support.'
      : 'Payment confirmed. Your subscription is active.';
    showStatus(message);
    addFamilyDashboardLink();
    updatePayButton();
    return 'paid';
  }

  showStatus('Stripe is still processing your payment. Your subscription and learning session activate only after Stripe confirms payment.', '', 'verify');
  return 'pending';
}

async function initialize() {
  const attempt = ++initializationAttempt;
  const checkoutState = initialParams.get('checkout');
  const sessionId = initialParams.get('session_id');
  checkoutLoading.hidden = false;
  checkoutError.hidden = true;
  checkoutContent.hidden = true;
  form.hidden = true;
  contactFields.disabled = false;
  sessionBooking.hidden = false;
  payButton.hidden = false;
  stripeCheckout.hidden = true;
  paymentMethodPanel.hidden = true;
  stripeCheckoutPlaceholder.hidden = false;
  applyPaymentMethod();
  verifyPaymentButton.hidden = true;
  retryBookingButton.hidden = true;
  parentAuthLinks.hidden = true;
  showStatus('');
  sessionReady = false;
  bookingOptionsReady = false;
  checkoutComplete = false;
  checkoutCreated = false;
  linkedLearnerCount = undefined;
  paymentSessionId = sessionId || '';
  updatePayButton();

  try {
    if (!(await isStripeCheckoutConfigured()) && !(checkoutState === 'success' && sessionId)) {
      throw new Error('Secure card entry is not ready yet. Please try again in a moment or contact support.');
    }
    await loadQuote();
    const restoredUser = await restoreAuthSession();
    if (attempt !== initializationAttempt) return;
    sessionReady = true;
    const user = restoredUser || getCurrentUser();
    const isParent = user?.role === 'parent';
    headerAuthLinks.hidden = isParent;

    if (checkoutState === 'success' && sessionId) {
      if (!isParent) {
        checkoutLoading.hidden = true;
        checkoutContent.hidden = false;
        parentAuthLinks.hidden = false;
        showStatus('Sign in to your verified parent account to confirm this payment.');
        return;
      }
      checkoutLoading.hidden = true;
      checkoutContent.hidden = false;
      await verifyReturn(sessionId);
      return;
    }

    if (!isParent) {
      checkoutLoading.hidden = true;
      checkoutContent.hidden = false;
      parentAuthLinks.hidden = false;
      showStatus(user
        ? 'Checkout is available to verified parent accounts. Complete parent account setup to continue.'
        : 'Sign in with a verified parent account before starting checkout.');
      return;
    }

    showParentContact(user);
    const options = await loadBookingOptions();
    if (attempt !== initializationAttempt) return;
    checkoutLoading.hidden = true;
    checkoutContent.hidden = false;
    if (options.learnerCount === 0) {
      showStatus('Link and verify a learner account with your parent profile before booking a session.', 'error');
      addFamilyDashboardLink();
    } else if (options.slotCount === 0) {
      showStatus('There are no available tutor times in the next 60 days. Refresh availability or try again later.', 'error', 'booking');
    } else {
      form.hidden = false;
      paymentMethodPanel.hidden = false;
      stripeCheckout.hidden = false;
      applyPaymentMethod();
      if (checkoutState === 'cancelled') {
        showStatus('Payment was cancelled. No subscription was activated. Review your details and retry when ready.');
      }
    }
  } catch (error) {
    if (attempt !== initializationAttempt) return;
    showPreparationError(error);
  }
}

sessionDateSelect.addEventListener('change', renderSessionTimes);
learnerSelect.addEventListener('change', updatePayButton);
sessionTimeSelect.addEventListener('change', updatePayButton);
for (const input of [parentNameInput, parentEmailInput, parentPhoneInput]) {
  input.addEventListener('input', updatePayButton);
}
planSelect.addEventListener('change', () => void refreshQuote());
billingSelect.addEventListener('change', () => void refreshQuote());
currencySelect?.addEventListener('change', () => void refreshQuote());
retryCheckoutButton.addEventListener('click', () => void initialize());

retryBookingButton.addEventListener('click', async () => {
  retryBookingButton.disabled = true;
  retryBookingButton.textContent = 'Checking availability…';
  try {
    const options = await loadBookingOptions();
    if (options.learnerCount === 0) {
      showStatus('Link and verify a learner account with your parent profile before booking a session.', 'error');
      addFamilyDashboardLink();
    } else if (options.slotCount === 0) {
      showStatus('There are no available tutor times in the next 60 days. Please try again later.', 'error', 'booking');
    } else {
      form.hidden = false;
      showStatus('');
    }
  } catch (error) {
    showStatus(error instanceof Error ? error.message : 'Available session times could not be refreshed.', 'error', 'booking');
  } finally {
    retryBookingButton.disabled = false;
    retryBookingButton.textContent = 'Refresh available times';
  }
});

verifyPaymentButton.addEventListener('click', async () => {
  if (!paymentSessionId) return;
  verifyPaymentButton.disabled = true;
  verifyPaymentButton.textContent = 'Checking with Stripe…';
  try {
    await verifyReturn(paymentSessionId);
  } catch (error) {
    showStatus(error instanceof Error ? error.message : 'Payment status could not be checked. Try again.', 'error', 'verify');
  } finally {
    verifyPaymentButton.disabled = false;
    verifyPaymentButton.textContent = 'Check payment status';
  }
});

async function startCheckout() {
  if (submitting) return;
  if (getCurrentUser()?.role !== 'parent') {
    showStatus('Sign in with a verified parent account before starting checkout.', 'error');
    return;
  }
  if (!form.reportValidity()) return;

  submitting = true;
  applyPaymentMethod();
  updatePayButton();
  payButton.textContent = 'Preparing secure payment…';
  showStatus('Reserving your learning session and preparing Stripe checkout…');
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
        paymentMethod,
        childProfileId: learnerSelect.value,
        startAt: sessionTimeSelect.value,
        customerName: parentNameInput.value.trim(),
        customerEmail: parentEmailInput.value.trim(),
        customerPhone: parentPhoneInput.value.trim(),
      }),
      cache: 'no-store',
    });
    const result = await readJson(response);
    if (!response.ok) throw new Error(result?.error || 'Secure checkout could not be started.');
    if (typeof result.clientSecret !== 'string' || typeof result.sessionId !== 'string') {
      throw new Error('The secure payment form could not be prepared. Please try again.');
    }
    checkoutCreated = true;
    paymentSessionId = result.sessionId;
    planSelect.disabled = true;
    billingSelect.disabled = true;
    if (currencySelect) currencySelect.disabled = true;
    stripeCheckout.hidden = false;
    stripeCheckoutPlaceholder.hidden = true;
    contactFields.disabled = true;
    sessionBooking.hidden = true;
    payButton.hidden = true;
    showStatus('Your session is reserved. Enter your payment details in the secure form.');
    unmountStripeCheckout?.();
    unmountStripeCheckout = await mountStripeCheckout(stripePaymentMount, {
      clientSecret: result.clientSecret,
      sessionId: result.sessionId,
      method: paymentMethod,
      amount: formatMoney(quote.chargeAmountMinorUnits, quote.chargeCurrency),
      onComplete: () => verifyReturn(result.sessionId),
      onError: (message) => showStatus(message, 'error', 'verify'),
    });
    stripeCheckout.scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (error) {
    showStatus(error instanceof Error ? error.message : 'Checkout could not be started. Please try again.', 'error');
    checkoutCreated = false;
    planSelect.disabled = false;
    billingSelect.disabled = false;
    if (currencySelect) currencySelect.disabled = false;
    form.hidden = false;
    contactFields.disabled = false;
    sessionBooking.hidden = false;
    payButton.hidden = false;
    stripeCheckout.hidden = true;
    stripeCheckoutPlaceholder.hidden = false;
    unmountStripeCheckout?.();
    submitting = false;
    updatePayButton();
    return;
  } finally {
    submitting = false;
    payButton.textContent = 'Continue to secure payment';
    applyPaymentMethod();
    updatePayButton();
  }
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  void startCheckout();
});

paymentMethodTabs?.addEventListener('click', (event) => {
  const tab = event.target.closest('[data-payment-method]');
  if (!tab || tab.disabled) return;
  selectPaymentMethod(tab.dataset.paymentMethod);
});

payByBankButton?.addEventListener('click', () => {
  if (quote?.chargeCurrency !== 'USD') {
    showStatus('Bank transfer is available for USD payments only. Choose the Card method to pay.', 'error');
    return;
  }
  paymentMethod = 'bank';
  applyPaymentMethod();
  void startCheckout();
});

void initialize();
