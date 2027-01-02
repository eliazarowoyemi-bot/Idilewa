import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { loadStripe } from '@stripe/stripe-js';
import {
  CheckoutElementsProvider,
  PaymentElement,
  useCheckoutElements,
} from '@stripe/react-stripe-js/checkout';

const buildTimeKey = import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY
  || import.meta.env.VITE_STRIPE_PUBLISHABLE
  || import.meta.env.STRIPE_PUBLISHABLE_KEY;
const PUBLISHABLE_KEY_PATTERN = /^pk_(test|live)_[A-Za-z0-9]+$/;
let configRequest;
let stripePromise;

function readKey(value) {
  if (typeof value !== 'string') return '';
  const cleaned = value.trim().replace(/^["'`]+|["'`;]+$/g, '').trim();
  return PUBLISHABLE_KEY_PATTERN.test(cleaned) ? cleaned : '';
}

/**
 * Finds the public Stripe key. The build can embed it, but the key also comes
 * from /api/payments/config so a key saved in Vercel after the build still works.
 */
export function loadPaymentConfig() {
  if (!configRequest) {
    configRequest = fetch('/api/payments/config', {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    })
      .then(async (response) => {
        if (!response.ok) return null;
        return response.json().catch(() => null);
      })
      .catch(() => null);
  }
  return configRequest;
}

export async function resolveStripePublishableKey() {
  const embedded = readKey(buildTimeKey);
  if (embedded) return embedded;
  const config = await loadPaymentConfig();
  return readKey(config?.publishableKey);
}

export async function isStripeCheckoutConfigured() {
  return Boolean(await resolveStripePublishableKey());
}

async function getStripe() {
  const key = await resolveStripePublishableKey();
  if (!key) return null;
  stripePromise ||= loadStripe(key);
  return stripePromise;
}

/** Starts the Stripe.js download while the page finishes preparing, so the
 *  first payment option opens without waiting for the script. */
export async function preloadStripe() {
  try {
    return await getStripe();
  } catch {
    return null;
  }
}

const RESTART_REASONS = /expired|no such checkout|resource_missing|session.*(ended|closed)|already (completed|used)/i;
/**
 * A page left open across a deploy can still hold a payment bundle that passes
 * its own return URL to `confirm()`. Stripe refuses that outright, and the
 * sentence it returns reads like an internal error, so it is turned into the
 * one thing the buyer can act on: start a fresh form.
 */
const RETURN_URL_CONFLICT = /returnUrl[\s\S]{0,40}return_url|return_url[\s\S]{0,40}returnUrl/i;

/** The error code Stripe attaches is the one worth keeping; the sentence can
 *  change and is shown to the buyer, never stored. */
function problemCode(error) {
  const code = typeof error?.code === 'string' ? error.code : '';
  const decline = typeof error?.decline_code === 'string' ? error.decline_code : '';
  return [code, decline].filter(Boolean).join(':').slice(0, 64);
}

/** A failed payment must never be silent, so the reason is kept on the server
 *  where an operator can read it without asking the buyer to describe what
 *  they saw. No card data and no free text leaves the browser. */
function reportCheckoutProblem(stage, error, message) {
  try {
    fetch('/api/payments/checkout-error', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        stage,
        code: problemCode(error) || stage,
        type: typeof error?.type === 'string' ? error.type.slice(0, 40) : '',
        message: typeof message === 'string' ? message.slice(0, 200) : '',
      }),
      cache: 'no-store',
      keepalive: true,
    }).catch(() => {});
  } catch {
    // Reporting is best effort; the buyer already sees the message.
  }
}

function CheckoutForm({ amount, onComplete, onError, onRestart, method }) {
  const checkoutState = useCheckoutElements();
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [hint, setHint] = useState('');
  const [touched, setTouched] = useState(false);
  const [elementEmpty, setElementEmpty] = useState(true);
  const [loadError, setLoadError] = useState('');

  if (submitted) {
    return React.createElement('p', { className: 'stripe-loading', role: 'status' }, 'Payment submitted. Waiting for Stripe confirmation…');
  }
  if (checkoutState.type === 'loading') {
    return React.createElement('p', { className: 'stripe-loading', role: 'status' }, 'Loading secure payment options…');
  }
  if (checkoutState.type === 'error') {
    const message = checkoutState.error?.message || 'The secure payment form could not be opened.';
    return React.createElement('div', { className: 'stripe-recover' },
      React.createElement('p', { className: 'stripe-error', role: 'alert' }, message),
      onRestart ? React.createElement('button', {
        className: 'btn green wide pay-secure',
        type: 'button',
        onClick: () => { onRestart(message); },
      }, 'Start A New Payment Form') : null);
  }

  const checkout = checkoutState.checkout;

  function incompleteMessage() {
    if (loadError) return loadError;
    if (elementEmpty) return 'Enter your card details to continue.';
    return 'Check the payment details above: the card number, expiry, security code, name or billing address is not complete yet.';
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setTouched(true);
    if (elementEmpty) {
      // Nothing has been typed, so there is nothing for Stripe to check and no
      // request worth making.
      const message = incompleteMessage();
      setHint(message);
      reportCheckoutProblem('empty', null, message);
      return;
    }
    setSubmitting(true);
    // The banner and the spinner never share the screen: a buyer who pressed
    // Pay must not read "some details are missing" underneath "Confirming…".
    setErrorMessage('');
    setHint('');
    try {
      // The return URL belongs to the Checkout Session the server created, so
      // confirm() is never handed a second one. Stripe checks every element and
      // names the field it wants: refusing to submit on `canConfirm` showed
      // "some details are missing" to a buyer whose details were filled in for
      // them, and never said which field was wrong.
      const result = await checkout.confirm({ redirect: 'if_required' });
      if (result.type === 'error') {
        const message = result.error?.message || 'The payment could not be completed. Check your details and try again.';
        reportCheckoutProblem('confirm', result.error, message);
        if (onRestart && RETURN_URL_CONFLICT.test(message)) {
          const friendly = 'This payment form was out of date, so Stripe did not take the payment.';
          setErrorMessage(friendly);
          onRestart(friendly);
          return;
        }
        if (onRestart && RESTART_REASONS.test(message)) {
          setErrorMessage(message);
          onRestart(message);
          return;
        }
        setErrorMessage(message);
        onError(message);
        return;
      }
      setSubmitted(true);
      await onComplete();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'The payment could not be completed. Please try again.';
      reportCheckoutProblem('confirm-throw', error, message);
      if (onRestart && RETURN_URL_CONFLICT.test(message)) {
        const friendly = 'This payment form was out of date, so Stripe did not take the payment.';
        setErrorMessage(friendly);
        onRestart(friendly);
        return;
      }
      setErrorMessage(message);
      onError(message);
    } finally {
      setSubmitting(false);
    }
  }

  const payLabel = method === 'bank'
    ? 'Pay by Bank Transfer'
    : method === 'link' ? 'Pay with Stripe' : 'Pay Securely';
  const visibleHint = submitting ? '' : hint || (touched && !checkout.canConfirm && elementEmpty ? incompleteMessage() : '');
  return React.createElement('form', {
    className: 'stripe-payment-form',
    onSubmit: handleSubmit,
    'aria-label': 'Secure payment form',
  },
  React.createElement(PaymentElement, {
    options: { layout: 'tabs' },
    onChange: (event) => {
      setElementEmpty(event.empty !== false);
      if (event.complete) {
        setHint('');
      }
    },
    onLoadError: (event) => {
      const message = event?.error?.message
        ? `The secure card form could not load: ${event.error.message}`
        : 'The secure card form could not load. A content blocker or a network filter may be stopping Stripe; turn it off and reload this page.';
      setLoadError(message);
      reportCheckoutProblem('load', event?.error, message);
    },
  }),
  visibleHint ? React.createElement('p', { className: 'stripe-hint', role: 'alert' }, visibleHint) : null,
  errorMessage ? React.createElement('p', {
    className: 'stripe-error',
    role: 'alert',
  }, errorMessage) : null,
  React.createElement('button', {
    className: 'btn green wide pay-secure',
    type: 'submit',
    // Never disabled: a disabled button cannot explain itself, which is how a
    // buyer ends up pressing Pay and seeing nothing happen.
    disabled: submitting,
  },
  React.createElement('svg', {
    'aria-hidden': 'true',
    viewBox: '0 0 24 24',
    focusable: 'false',
  }, React.createElement('path', {
    d: 'M12 2 4 5v6c0 5 3.4 9 8 11 4.6-2 8-6 8-11V5l-8-3Zm0 5a2 2 0 0 1 2 2v2h1v5H9v-5h1V9a2 2 0 0 1 2-2Zm0 2a1 1 0 0 0-1 1v1h2V10a1 1 0 0 0-1-1Z',
    fill: 'currentColor',
  })),
  React.createElement('span', null, submitting ? 'Confirming payment…' : payLabel)));
}

export async function mountStripeCheckout(container, {
  clientSecret,
  amount,
  sessionId,
  method = 'card',
  onComplete,
  onError,
  onRestart,
}) {
  const stripe = await getStripe();
  if (!stripe) {
    throw new Error('Secure card entry is not set up yet. Please try again in a moment or contact support.');
  }
  if (!container || typeof clientSecret !== 'string' || typeof sessionId !== 'string') {
    throw new Error('The secure payment form could not be initialized. Please restart checkout.');
  }

  const root = createRoot(container);
  root.render(React.createElement(CheckoutElementsProvider, {
    stripe,
    options: {
      clientSecret,
      elementsOptions: {
        appearance: {
          theme: 'stripe',
          labels: 'floating',
          variables: {
            colorPrimary: '#0a7c36',
            colorText: '#0F172A',
            colorTextSecondary: '#475569',
            colorDanger: '#9b3d2c',
            colorBackground: '#FFFFFF',
            borderRadius: '12px',
            fontFamily: 'var(--font-sans)',
            fontSizeBase: '16px',
            spacingUnit: '4px',
          },
          rules: {
            '.Input': {
              border: '1px solid #dfe6e2',
              backgroundColor: '#FFFFFF',
              boxShadow: 'none',
              padding: '13px 14px',
              minHeight: '52px',
            },
            '.Input:focus': {
              border: '1px solid #0a7c36',
              boxShadow: '0 0 0 3px rgba(10, 124, 54, 0.16)',
            },
            '.Label': {
              fontSize: '13px',
              fontWeight: '700',
              color: '#1b4332',
            },
            '.Tab': {
              border: '1px solid #dfe6e2',
              backgroundColor: '#FFFFFF',
              boxShadow: 'none',
            },
            '.Tab--selected': {
              border: '1px solid #0a7c36',
              backgroundColor: '#f3fbf5',
            },
          },
        },
      },
    },
  }, React.createElement(CheckoutForm, {
    amount,
    method,
    onComplete,
    onError,
    onRestart,
  })));
  return () => root.unmount();
}
