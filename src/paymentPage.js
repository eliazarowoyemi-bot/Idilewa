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
const payByBankButton = document.getElementById('payByBankBtn');
const stripeCheckoutTitle = document.getElementById('stripeCheckoutTitle');
const stripeCheckoutPlaceholder = document.getElementById('stripeCheckoutPlaceholder');
const PAYMENT_METHODS = {
  card: { title: 'Card Details' },
  link: { title: 'Stripe to Stripe' },
  bank: { title: 'Bank Transfer' },
  other: { title: 'Other Payment Methods' },
};
let quote;
let paymentMethod = 'card';
let sessionReady = false;
let parentReady = false;
let bookingOptionsReady = false;
let submitting = false;
let checkoutComplete = false;
let checkoutCreated = false;
let stripeMounted = false;
let autoCheckoutBlocked = false;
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

function setCardNotice(message) {
  if (!stripeCheckoutPlaceholder) return;
  stripeCheckoutPlaceholder.textContent = message || '';
  stripeCheckoutPlaceholder.hidden = !message;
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
  try {
    await loadQuote();
    updateCheckoutUrl();
    if (checkoutCreated && parentReady && !checkoutComplete) {
      void startCheckout({ auto: true });
    } else {
      showStatus('');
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
    updatePaymentControls();
  }
}

function contactFieldsAreValid() {
  return [parentNameInput, parentEmailInput, parentPhoneInput].every((input) => (
    input.value.trim().length > 0 && input.checkValidity()
  ));
}

function bankTransferAvailable() {
  return quote?.chargeCurrency === 'USD';
}

function applyPaymentMethod() {
  const copy = PAYMENT_METHODS[paymentMethod] || PAYMENT_METHODS.card;
  const bankAvailable = bankTransferAvailable();
  for (const tab of paymentMethodTabs.querySelectorAll('[data-payment-method]')) {
    const selected = tab.dataset.paymentMethod === paymentMethod;
    tab.classList.toggle('is-selected', selected);
    tab.setAttribute('aria-checked', String(selected));
    const isBank = tab.dataset.paymentMethod === 'bank';
    tab.disabled = isBank && !bankAvailable;
    if (isBank) tab.title = bankAvailable ? '' : 'Bank transfer is available for USD payments only.';
  }
  stripeCheckoutTitle.textContent = copy.title;
  payByBankButton.disabled = !bankAvailable || submitting || checkoutComplete;
}

function selectPaymentMethod(method) {
  if (!PAYMENT_METHODS[method] || method === paymentMethod) return;
  if (method === 'bank' && !bankTransferAvailable()) return;
  paymentMethod = method;
  autoCheckoutBlocked = false;
  applyPaymentMethod();
  if (checkoutCreated && !checkoutComplete && !submitting) void startCheckout({ auto: true });
}

/**
 * Starts checkout on its own as soon as a parent has a plan, a learner, a
 * session time and contact details. This shows the secure card input boxes
 * straight away, as on the payment design.
 */
function maybeStartCheckout() {
  if (!parentReady || !quote || !bookingOptionsReady || checkoutComplete || submitting || checkoutCreated || autoCheckoutBlocked) return;
  if (!learnerSelect.value || !sessionTimeSelect.value || !contactFieldsAreValid()) return;
  void startCheckout({ auto: true });
}

function updatePaymentControls() {
  applyPaymentMethod();
  maybeStartCheckout();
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
}

function selectDefaultBooking() {
  if (!learnerSelect.value && learnerSelect.options.length > 1) learnerSelect.selectedIndex = 1;
  if (!sessionDateSelect.value && sessionDateSelect.options.length > 1) {
    sessionDateSelect.selectedIndex = 1;
    renderSessionTimes();
  }
  if (!sessionTimeSelect.value && sessionTimeSelect.options.length > 1) sessionTimeSelect.selectedIndex = 1;
}

async function loadBookingOptions() {
  bookingOptionsReady = false;
  updatePaymentControls();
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
    updatePaymentControls();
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
  learnerSelect.disabled = false;
  sessionDateSelect.disabled = false;
  sessionTimeSelect.disabled = true;
  sessionBooking.hidden = false;
  stripeCheckout.hidden = false;
  paymentMethodPanel.hidden = true;
  stripeCheckoutPlaceholder.hidden = false;
  setCardNotice('Preparing secure card entry…');
  verifyPaymentButton.hidden = true;
  retryBookingButton.hidden = true;
  parentAuthLinks.hidden = true;
  showStatus('');
  sessionReady = false;
  parentReady = false;
  bookingOptionsReady = false;
  checkoutComplete = false;
  checkoutCreated = false;
  autoCheckoutBlocked = false;
  stripeMounted = false;
  unmountStripeCheckout?.();
  unmountStripeCheckout = undefined;
  linkedLearnerCount = undefined;
  paymentSessionId = sessionId || '';
  applyPaymentMethod();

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
    parentReady = isParent;
    headerAuthLinks.hidden = isParent;

    if (checkoutState === 'success' && sessionId) {
      if (!isParent) {
        checkoutLoading.hidden = true;
        checkoutContent.hidden = false;
        paymentMethodPanel.hidden = false;
        parentAuthLinks.hidden = false;
        setCardNotice('Sign in to your verified parent account to confirm this payment.');
        applyPaymentMethod();
        showStatus('Sign in to your verified parent account to confirm this payment.');
        return;
      }
      checkoutLoading.hidden = true;
      checkoutContent.hidden = false;
      paymentMethodPanel.hidden = false;
      setCardNotice('');
      applyPaymentMethod();
      await verifyReturn(sessionId);
      return;
    }

    if (!isParent) {
      checkoutLoading.hidden = true;
      checkoutContent.hidden = false;
      paymentMethodPanel.hidden = false;
      parentAuthLinks.hidden = false;
      form.hidden = true;
      applyPaymentMethod();
      setCardNotice(user
        ? 'Only a parent account can enter card details and pay. Switch to your parent account to continue.'
        : 'Sign in with your parent account to enter card details and pay securely.');
      showStatus('');
      return;
    }

    showParentContact(user);
    const options = await loadBookingOptions();
    if (attempt !== initializationAttempt) return;
    checkoutLoading.hidden = true;
    checkoutContent.hidden = false;
    paymentMethodPanel.hidden = false;
    applyPaymentMethod();
    if (options.learnerCount === 0) {
      setCardNotice('Link and verify a learner account to enter card details and pay.');
      showStatus('Link and verify a learner account with your parent profile before booking a session.', 'error');
      addFamilyDashboardLink();
    } else if (options.slotCount === 0) {
      setCardNotice('No tutor times are open right now. Refresh availability to enter card details.');
      showStatus('There are no available tutor times in the next 60 days. Refresh availability or try again later.', 'error', 'booking');
    } else {
      form.hidden = false;
      setCardNotice('Preparing secure card entry…');
      selectDefaultBooking();
      if (checkoutState === 'cancelled') {
        showStatus('Payment was cancelled. No subscription was activated. Review your details and retry when ready.');
      }
      updatePaymentControls();
    }
  } catch (error) {
    if (attempt !== initializationAttempt) return;
    showPreparationError(error);
  }
}

function restartBookingCheckout() {
  if (checkoutCreated && !checkoutComplete && !submitting) void startCheckout({ auto: true });
}

sessionDateSelect.addEventListener('change', () => {
  autoCheckoutBlocked = false;
  renderSessionTimes();
  if (checkoutCreated && !checkoutComplete && !submitting) {
    if (!sessionTimeSelect.value && sessionTimeSelect.options.length > 1) sessionTimeSelect.selectedIndex = 1;
  }
  restartBookingCheckout();
  updatePaymentControls();
});
learnerSelect.addEventListener('change', () => {
  autoCheckoutBlocked = false;
  restartBookingCheckout();
  updatePaymentControls();
});
sessionTimeSelect.addEventListener('change', () => {
  autoCheckoutBlocked = false;
  restartBookingCheckout();
  updatePaymentControls();
});
for (const input of [parentNameInput, parentEmailInput, parentPhoneInput]) {
  input.addEventListener('input', () => {
    autoCheckoutBlocked = false;
    updatePaymentControls();
  });
}
planSelect.addEventListener('change', () => void refreshQuote());
billingSelect.addEventListener('change', () => void refreshQuote());
currencySelect?.addEventListener('change', () => void refreshQuote());
retryCheckoutButton.addEventListener('click', () => void initialize());

retryBookingButton.addEventListener('click', async () => {
  autoCheckoutBlocked = false;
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
      setCardNotice('Preparing secure card entry…');
      selectDefaultBooking();
      showStatus('');
      updatePaymentControls();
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

async function startCheckout({ auto = false } = {}) {
  if (submitting || checkoutComplete) return;
  if (getCurrentUser()?.role !== 'parent') {
    showStatus('Sign in with a verified parent account before starting checkout.', 'error');
    return;
  }
  if (!form.reportValidity()) return;

  submitting = true;
  applyPaymentMethod();
  if (!stripeMounted) {
    setCardNotice('Preparing secure card entry…');
  } else {
    stripePaymentMount.dataset.updating = 'true';
  }
  if (auto) showStatus('');
  if (!auto) showStatus('Reserving your learning session and preparing Stripe checkout…');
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
    stripeCheckout.hidden = false;
    unmountStripeCheckout?.();
    unmountStripeCheckout = undefined;
    stripeMounted = false;
    setCardNotice('');
    showStatus('Your session is reserved. Enter your payment details to pay securely.');
    unmountStripeCheckout = await mountStripeCheckout(stripePaymentMount, {
      clientSecret: result.clientSecret,
      sessionId: result.sessionId,
      method: paymentMethod,
      amount: formatMoney(quote.chargeAmountMinorUnits, quote.chargeCurrency),
      onComplete: () => verifyReturn(result.sessionId),
      onError: (message) => showStatus(message, 'error', 'verify'),
    });
    stripeMounted = true;
    if (!auto) stripeCheckout.scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (error) {
    showStatus(error instanceof Error ? error.message : 'Checkout could not be started. Please try again.', 'error', checkoutCreated ? 'verify' : '');
    if (!stripeMounted) {
      checkoutCreated = false;
      autoCheckoutBlocked = true;
      setCardNotice(error instanceof Error ? error.message : 'Secure card entry is not ready. Please try again.');
    }
  } finally {
    submitting = false;
    delete stripePaymentMount.dataset.updating;
    applyPaymentMethod();
    updatePaymentControls();
  }
}

paymentMethodTabs?.addEventListener('click', (event) => {
  const tab = event.target.closest('[data-payment-method]');
  if (!tab || tab.disabled) return;
  if (!parentReady) {
    showStatus('Sign in with a verified parent account to choose a payment method.', 'error');
    return;
  }
  selectPaymentMethod(tab.dataset.paymentMethod);
});

payByBankButton?.addEventListener('click', () => {
  if (!bankTransferAvailable()) {
    showStatus('Bank transfer is available for USD payments only. Choose the Card method to pay.', 'error');
    return;
  }
  if (!parentReady) {
    showStatus('Sign in with a verified parent account to pay by bank transfer.', 'error');
    return;
  }
  paymentMethod = 'bank';
  applyPaymentMethod();
  void startCheckout();
});

void initialize();
