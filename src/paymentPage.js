import { CURRENCIES, formatMoney, getCurrency, getPlanQuote } from './billingCatalog.js';
import { dateLabel, initPaymentHistory } from './paymentHistory.js';
import { isStripeCheckoutConfigured, loadPaymentConfig, mountStripeCheckout, preloadStripe } from './stripeCheckout.js';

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
const bankTransferPanel = document.getElementById('bankTransferPanel');
const bankTransferContent = document.getElementById('bankTransferContent');
const paymentMethodPanel = document.getElementById('paymentMethodPanel');
const paymentMethodTabs = document.getElementById('paymentMethodTabs');
const stripeCheckoutTitle = document.getElementById('stripeCheckoutTitle');
const stripeCheckoutPlaceholder = document.getElementById('stripeCheckoutPlaceholder');

const PAYMENT_METHODS = {
  card: { title: 'Card Details' },
  bank: { title: 'Bank Transfer' },
};
const GUEST_MESSAGE = 'Sign in to your parent account, or create one, to pay.';
const SUPPORT_FALLBACK_EMAIL = 'idilewa2026@gmail.com';
const BANK_NOT_CONFIGURED_MESSAGE = 'Bank transfer details are not available on this page yet. Email us and we will send you the account details for your plan.';

let quote;
let paymentMethod = 'card';
let parentReady = false;
let signedInUser = null;
let bankTransfer = { available: false, supportEmail: SUPPORT_FALLBACK_EMAIL };
let submitting = false;
let checkoutComplete = false;
let checkoutCreated = false;
let stripeMounted = false;
let initializationAttempt = 0;
let paymentSessionId = '';
let unmountStripeCheckout;
const pendingCheckoutSessions = new Map();
const quoteCache = new Map();
let supabaseModulePromise;

function loadSupabase() {
  supabaseModulePromise ||= import('./supabaseClient.js');
  return supabaseModulePromise;
}

async function sessionToken() {
  const { getSessionAccessToken } = await loadSupabase();
  return getSessionAccessToken();
}

const paymentHistory = initPaymentHistory({ getToken: sessionToken });

function currentUser() {
  try {
    const raw = window.localStorage.getItem('idilewa_auth_user');
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function hasStoredSession() {
  try {
    return Object.keys(window.localStorage).some((key) => key.startsWith('sb-') && key.endsWith('-auth-token'));
  } catch {
    return false;
  }
}

function checkoutSessionKey(method) {
  return `${plan}|${billingPeriod}|${currency}|${method}`;
}

function localQuoteFor(nextPlan, nextBilling, nextCurrency) {
  return getPlanQuote(nextPlan, nextBilling, nextCurrency);
}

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

function applyQuote(result) {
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

async function loadQuote() {
  if (!['premium', 'family'].includes(plan) || !['monthly', 'yearly'].includes(billingPeriod)) {
    throw new Error('Choose A Valid Paid Plan And Billing Cycle From The Pricing Page.');
  }
  if (!getCurrency(currency)) currency = 'USD';
  const cacheKey = `${plan}:${billingPeriod}:${currency}`;
  const cached = quoteCache.get(cacheKey);
  if (cached) {
    applyQuote(cached);
    return;
  }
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

  quoteCache.set(cacheKey, result);
  applyQuote(result);
}

function updateCheckoutUrl() {
  const url = new URL(window.location.href);
  url.searchParams.set('plan', plan);
  url.searchParams.set('billing', billingPeriod);
  url.searchParams.set('currency', currency);
  window.history.replaceState(null, '', url);
}

function bankTransferAvailable() {
  return bankTransfer?.available === true;
}

function bankTransferSupportEmail() {
  return bankTransfer?.supportEmail || SUPPORT_FALLBACK_EMAIL;
}

function bankTransferAmount() {
  if (!quote) return '';
  const bankCurrency = bankTransfer?.bankCurrency;
  if (bankCurrency && bankCurrency !== quote.currency) {
    const bankQuote = getPlanQuote(plan, billingPeriod, bankCurrency);
    if (bankQuote) return formatMoney(bankQuote.amountMinorUnits, bankQuote.currency);
  }
  return formatMoney(quote.amountMinorUnits, quote.currency);
}

function bankTransferReference() {
  const id = signedInUser?.id || currentUser()?.id || 'PARENT';
  const planCode = plan === 'family' ? 'FAM' : 'PRM';
  const periodCode = billingPeriod === 'yearly' ? 'YR' : 'MO';
  const accountCode = String(id).replace(/[^a-zA-Z0-9]/g, '').slice(0, 8).toUpperCase() || 'PARENT';
  return `IDL-${planCode}-${periodCode}-${accountCode}`;
}

function appendBankTransferRow(list, label, value) {
  if (!value) return;
  const row = document.createElement('div');
  row.className = 'bank-transfer-row';
  const term = document.createElement('dt');
  term.textContent = label;
  const detail = document.createElement('dd');
  detail.textContent = value;
  row.append(term, detail);
  list.append(row);
}

function bankTransferCopyText(rows) {
  return rows.map(([label, value]) => `${label}: ${value}`).join('\n');
}

function renderBankTransferPanel() {
  if (!bankTransferContent) return;
  bankTransferContent.replaceChildren();
  const supportEmail = bankTransferSupportEmail();

  if (!parentReady) {
    const note = document.createElement('p');
    note.className = 'bank-transfer-missing';
    note.textContent = GUEST_MESSAGE;
    bankTransferContent.append(note);
    return;
  }

  if (!bankTransferAvailable()) {
    const note = document.createElement('p');
    note.className = 'bank-transfer-missing';
    note.textContent = `${BANK_NOT_CONFIGURED_MESSAGE} `;
    const link = document.createElement('a');
    link.href = `mailto:${supportEmail}?subject=${encodeURIComponent('Idilewa bank transfer payment')}`;
    link.textContent = supportEmail;
    note.append(link);
    bankTransferContent.append(note);
    return;
  }

  const summary = document.createElement('p');
  summary.className = 'bank-transfer-summary';
  summary.textContent = 'Transfer the exact amount below to the Idilewa bank account. Include the payment reference so we can match your payment.';
  bankTransferContent.append(summary);

  const rows = [
    ['Amount to transfer', bankTransferAmount()],
    ['Bank name', bankTransfer.bankName],
    ['Account name', bankTransfer.accountName],
    ['Account number', bankTransfer.accountNumber],
    ['Sort code', bankTransfer.sortCode],
    ['Routing number', bankTransfer.routingNumber],
    ['IBAN', bankTransfer.iban],
    ['SWIFT/BIC', bankTransfer.swift],
    ['Payment reference', bankTransferReference()],
  ].filter(([, value]) => Boolean(value));

  const list = document.createElement('dl');
  list.className = 'bank-transfer-list';
  for (const [label, value] of rows) appendBankTransferRow(list, label, value);
  bankTransferContent.append(list);

  if (bankTransfer.instructions) {
    const instructions = document.createElement('p');
    instructions.className = 'bank-transfer-instructions';
    instructions.textContent = bankTransfer.instructions;
    bankTransferContent.append(instructions);
  }

  const actions = document.createElement('div');
  actions.className = 'bank-transfer-actions';
  const copyButton = document.createElement('button');
  copyButton.type = 'button';
  copyButton.className = 'bank-transfer-action is-primary';
  copyButton.textContent = 'Copy bank details';
  copyButton.addEventListener('click', async () => {
    const text = bankTransferCopyText(rows);
    try {
      await navigator.clipboard.writeText(text);
      copyButton.textContent = 'Bank details copied';
    } catch {
      copyButton.textContent = 'Select the details above to copy';
    }
    window.setTimeout(() => { copyButton.textContent = 'Copy bank details'; }, 2500);
  });
  const proofSubject = `Idilewa payment proof · ${bankTransferReference()}`;
  const proofBody = `Hello Idilewa,\n\nI have sent a bank transfer for the ${quote?.planName || 'selected'} plan.\nAmount: ${bankTransferAmount()}\nPayment reference: ${bankTransferReference()}\n\nPayment proof is attached.`;
  const proofLink = document.createElement('a');
  proofLink.className = 'bank-transfer-action';
  proofLink.href = `mailto:${supportEmail}?subject=${encodeURIComponent(proofSubject)}&body=${encodeURIComponent(proofBody)}`;
  proofLink.textContent = 'Email payment proof';
  actions.append(copyButton, proofLink);
  bankTransferContent.append(actions);

  const note = document.createElement('p');
  note.className = 'bank-transfer-note';
  note.textContent = `Your plan starts after we confirm the transfer. Send your payment proof to ${supportEmail} with reference ${bankTransferReference()}.`;
  bankTransferContent.append(note);
}

function clearStripeForm() {
  unmountStripeCheckout?.();
  unmountStripeCheckout = undefined;
  stripeMounted = false;
  checkoutCreated = false;
  paymentSessionId = '';
  setCardNotice('');
}

function applyPaymentMethod() {
  const copy = PAYMENT_METHODS[paymentMethod] || PAYMENT_METHODS.card;
  const usesStripe = paymentMethod !== 'bank';
  for (const tab of paymentMethodTabs.querySelectorAll('[data-payment-method]')) {
    const selected = tab.dataset.paymentMethod === paymentMethod;
    tab.classList.toggle('is-selected', selected);
    tab.setAttribute('aria-checked', String(selected));
    tab.disabled = checkoutComplete;
  }
  if (stripeCheckout) stripeCheckout.hidden = checkoutComplete || !usesStripe;
  if (bankTransferPanel) bankTransferPanel.hidden = checkoutComplete || usesStripe;
  if (usesStripe) stripeCheckoutTitle.textContent = copy.title;
  if (!usesStripe) renderBankTransferPanel();
}

function currentMethodNotice() {
  if (!parentReady) return GUEST_MESSAGE;
  if (paymentMethod === 'bank' && !bankTransferAvailable()) return `${BANK_NOT_CONFIGURED_MESSAGE} ${bankTransferSupportEmail()}`;
  return '';
}

async function refreshQuote() {
  const previousPlan = plan;
  const previousBillingPeriod = billingPeriod;
  const previousCurrency = currency;
  const previousQuote = quote;
  plan = planSelect.value;
  billingPeriod = billingSelect.value;
  if (currencySelect) currency = currencySelect.value;
  // Prices come from the shared catalogue, so the new total shows at once and
  // the server quote confirms it underneath.
  const optimistic = localQuoteFor(plan, billingPeriod, currency);
  if (optimistic) {
    applyQuote(optimistic);
    updateCheckoutUrl();
  }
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
      if (paymentMethod === 'bank') {
        showStatus(notice, notice ? 'error' : '');
      } else if (notice) {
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
    if (previousQuote) applyQuote(previousQuote);
    updateCheckoutUrl();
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
  applyPaymentMethod();
  if (paymentMethod === 'bank') {
    const notice = currentMethodNotice();
    if (notice) showStatus(notice, parentReady ? 'error' : '');
    return;
  }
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
  // Card and Link share one Stripe Elements form; keep it mounted so changing
  // tabs does not create another session or reload Stripe.
  if (checkoutCreated || stripeMounted) {
    setCardNotice(currentMethodNotice());
    return;
  }
  void startCheckout();
}

/**
 * A card that has just been confirmed can take a second or two to appear on the
 * session, and the subscription is attached a beat after the money moves. So the
 * page looks again instead of telling a parent who has paid that nothing happened.
 */
const CONFIRM_RETRY_DELAYS_MS = [0, 1_500, 3_000, 5_000];

async function settleAfterConfirm(sessionId) {
  let lastError;
  for (const delay of CONFIRM_RETRY_DELAYS_MS) {
    if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
    try {
      const status = await verifyReturn(sessionId);
      if (status !== 'pending') return status;
    } catch (error) {
      lastError = error;
    }
  }
  if (lastError) throw lastError;
  return 'pending';
}

/** The receipt a parent just earned, drawn without asking the network for it. */
function paidReceiptFallback() {
  if (!quote) return null;
  return {
    status: 'Paid',
    tone: 'paid',
    amount: formatMoney(quote.chargeAmountMinorUnits, quote.chargeCurrency),
    plan: quote.planName,
    period: quote.billingPeriod === 'yearly' ? 'Yearly' : 'Monthly',
    date: dateLabel(new Date().toISOString()),
  };
}

async function verifyReturn(sessionId) {
  showStatus('Verifying your payment with Stripe…');
  const { getSessionAccessToken } = await loadSupabase();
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
    // A payment that has just been taken is answered with the receipt and the
    // history, not with a line of text the parent has to trust.
    const historyLink = document.createElement('button');
    historyLink.type = 'button';
    historyLink.className = 'ph-inline';
    historyLink.dataset.phOpen = '';
    historyLink.textContent = 'View payment history';
    status.append(document.createTextNode(' '), link, document.createTextNode(' · '), historyLink);
    applyPaymentMethod();
    paymentHistory.setAvailable(true);
    void paymentHistory.open({ highlightNewest: true, fallback: paidReceiptFallback() });
    return 'paid';
  }

  showStatus('Stripe is still processing your payment. Your subscription activates only after Stripe confirms payment.', '', 'verify');
  return 'pending';
}

function requestCheckoutSession(method) {
  const key = checkoutSessionKey(method);
  const pending = pendingCheckoutSessions.get(key);
  if (pending) return pending;
  const request = (async () => {
    const { getSessionAccessToken } = await loadSupabase();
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
        paymentMethod: method,
      }),
      cache: 'no-store',
    });
    const result = await readJson(response);
    if (!response.ok) throw new Error(result?.error || 'Secure checkout could not be started.');
    if (typeof result.clientSecret !== 'string' || typeof result.sessionId !== 'string') {
      throw new Error('The Secure Payment Form Could Not Be Prepared. Please Try Again.');
    }
    const session = { clientSecret: result.clientSecret, sessionId: result.sessionId };
    return session;
  })().finally(() => {
    pendingCheckoutSessions.delete(key);
  });
  pendingCheckoutSessions.set(key, request);
  return request;
}

function primeCheckoutSession(method) {
  if (!method || method === 'bank' || !PAYMENT_METHODS[method]) return;
  if (!parentReady || !quote || checkoutComplete || submitting) return;
  if ((signedInUser || currentUser())?.role !== 'parent') return;
  if (currency !== quote.currency) return;
  // Warm the next payment option while the pointer or focus moves to it.
  void requestCheckoutSession(method).catch(() => {});
}

async function startCheckout() {
  if (submitting || checkoutComplete || !quote) return;
  if ((signedInUser || currentUser())?.role !== 'parent') return;
  const requestedMethod = paymentMethod;
  if (requestedMethod === 'bank') return;
  const requestKey = checkoutSessionKey(requestedMethod);

  submitting = true;
  applyPaymentMethod();
  setCardNotice('Preparing secure payment form…');
  showStatus('');
  let superseded = false;
  try {
    const session = await requestCheckoutSession(requestedMethod);
    if (requestedMethod !== paymentMethod || requestKey !== checkoutSessionKey(requestedMethod)) {
      superseded = true;
      return;
    }

    checkoutCreated = true;
    paymentSessionId = session.sessionId;
    stripeCheckout.hidden = false;
    unmountStripeCheckout?.();
    unmountStripeCheckout = undefined;
    stripeMounted = false;
    setCardNotice('');
    unmountStripeCheckout = await mountStripeCheckout(stripePaymentMount, {
      clientSecret: session.clientSecret,
      sessionId: session.sessionId,
      method: requestedMethod,
      amount: formatMoney(quote.chargeAmountMinorUnits, quote.chargeCurrency),
      onComplete: () => settleAfterConfirm(session.sessionId),
      onError: (message) => showStatus(message, 'error', 'verify'),
      // An expired or already-used Stripe session cannot be revived, so the
      // page mints a fresh one instead of leaving a dead form on screen.
      onRestart: (reason) => {
        showStatus(reason ? `${reason} A new payment form has been prepared — please enter your card again.` : 'Preparing a new secure payment form…', 'error');
        clearStripeForm();
        if (parentReady && !checkoutComplete) void startCheckout();
      },
    });
    if (requestedMethod !== paymentMethod || requestKey !== checkoutSessionKey(requestedMethod)) {
      // The parent picked another method while the form was mounting. Drop this
      // form and start again for the method they now want.
      unmountStripeCheckout?.();
      unmountStripeCheckout = undefined;
      checkoutCreated = false;
      stripeMounted = false;
      superseded = true;
      return;
    }
    stripeMounted = true;
  } catch (error) {
    checkoutCreated = false;
    const message = error instanceof Error ? error.message : 'Secure checkout could not be started. Please try again.';
    setCardNotice(message);
    showStatus(message, 'error');
  } finally {
    submitting = false;
    applyPaymentMethod();
    if (superseded && parentReady && !checkoutComplete && paymentMethod !== 'bank') {
      void startCheckout();
    }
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
  signedInUser = null;
  paymentHistory.setAvailable(false);
  checkoutComplete = false;
  checkoutCreated = false;
  stripeMounted = false;
  unmountStripeCheckout?.();
  unmountStripeCheckout = undefined;
  paymentSessionId = sessionId || '';
  applyPaymentMethod();

  const local = localQuoteFor(plan, billingPeriod, currency);
  if (!local) {
    showPreparationError(new Error('Choose A Valid Paid Plan And Billing Cycle From The Pricing Page.'));
    return;
  }
  quote = local;
  applyQuote(local);
  updateCheckoutUrl();
  // Show the order and the payment options at once. The secure services load
  // underneath instead of holding the whole page back.
  checkoutLoading.hidden = true;
  checkoutContent.hidden = false;
  paymentMethodPanel.hidden = false;
  setCardNotice('Checking your sign-in…');

  const configPromise = loadPaymentConfig();
  if (currentUser()?.role === 'parent') void preloadStripe();
  const restoreUser = currentUser() || hasStoredSession()
    ? loadSupabase().then(({ restoreAuthSession }) => restoreAuthSession()).catch(() => null)
    : Promise.resolve(null);
  const quotePromise = loadQuote();

  try {
    const [config, restoredUser] = await Promise.all([configPromise, restoreUser, quotePromise]);
    bankTransfer = {
      available: config?.bankTransfer?.available === true,
      bankName: config?.bankTransfer?.bankName || '',
      accountName: config?.bankTransfer?.accountName || '',
      accountNumber: config?.bankTransfer?.accountNumber || '',
      sortCode: config?.bankTransfer?.sortCode || '',
      routingNumber: config?.bankTransfer?.routingNumber || '',
      iban: config?.bankTransfer?.iban || '',
      swift: config?.bankTransfer?.swift || '',
      bankCurrency: config?.bankTransfer?.bankCurrency || '',
      instructions: config?.bankTransfer?.instructions || '',
      supportEmail: config?.bankTransfer?.supportEmail || SUPPORT_FALLBACK_EMAIL,
    };
    if (!(await isStripeCheckoutConfigured()) && !(checkoutState === 'success' && sessionId)) {
      throw new Error('Secure Payment Is Not Ready Yet. Please Try Again In A Moment Or Contact Support.');
    }
    if (attempt !== initializationAttempt) return;
    const user = restoredUser || currentUser();
    signedInUser = user || null;
    const isParent = user?.role === 'parent';
    if (isParent) void preloadStripe();
    parentReady = isParent;
    headerAuthLinks.hidden = isParent;
    paymentHistory.setAvailable(isParent);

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
    if (paymentMethod === 'bank') {
      showStatus(notice, notice ? 'error' : '');
    } else if (notice) {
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

function primeMethodFromEvent(event) {
  const tab = event.target instanceof Element ? event.target.closest('[data-payment-method]') : null;
  if (tab) primeCheckoutSession(tab.dataset.paymentMethod);
}
paymentMethodTabs?.addEventListener('pointerover', primeMethodFromEvent);
paymentMethodTabs?.addEventListener('focusin', primeMethodFromEvent);
paymentMethodTabs?.addEventListener('touchstart', primeMethodFromEvent, { passive: true });

void initialize();
