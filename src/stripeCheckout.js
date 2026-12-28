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

function CheckoutForm({ amount, returnUrl, onComplete, onError, method }) {
  const checkoutState = useCheckoutElements();
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  if (submitted) {
    return React.createElement('p', { className: 'stripe-loading', role: 'status' }, 'Payment submitted. Waiting for Stripe confirmation…');
  }
  if (checkoutState.type === 'loading') {
    return React.createElement('p', { className: 'stripe-loading', role: 'status' }, 'Loading secure payment options…');
  }
  if (checkoutState.type === 'error') {
    return React.createElement('p', { className: 'stripe-error', role: 'alert' }, checkoutState.error.message);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (!checkoutState.checkout.canConfirm) {
      setErrorMessage('Enter your payment details before paying.');
      return;
    }
    setSubmitting(true);
    setErrorMessage('');
    try {
      const result = await checkoutState.checkout.confirm({ returnUrl, redirect: 'if_required' });
      if (result.type === 'error') {
        const message = result.error.message || 'The payment could not be completed. Check your details and try again.';
        setErrorMessage(message);
        onError(message);
        return;
      }
      setSubmitted(true);
      await onComplete();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'The payment could not be completed. Please try again.';
      setErrorMessage(message);
      onError(message);
    } finally {
      setSubmitting(false);
    }
  }

  const payLabel = method === 'bank'
    ? 'Pay by Bank Transfer'
    : method === 'link' ? 'Pay with Stripe' : 'Pay Securely';
  return React.createElement('form', {
    className: 'stripe-payment-form',
    onSubmit: handleSubmit,
    'aria-label': 'Secure payment form',
  },
  React.createElement(PaymentElement, {
    options: { layout: 'tabs' },
  }),
  errorMessage ? React.createElement('p', {
    className: 'stripe-error',
    role: 'alert',
  }, errorMessage) : null,
  React.createElement('button', {
    className: 'btn green wide pay-secure',
    type: 'submit',
    disabled: submitting || !checkoutState.checkout.canConfirm,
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
}) {
  const stripe = await getStripe();
  if (!stripe) {
    throw new Error('Secure card entry is not set up yet. Please try again in a moment or contact support.');
  }
  if (!container || typeof clientSecret !== 'string' || typeof sessionId !== 'string') {
    throw new Error('The secure payment form could not be initialized. Please restart checkout.');
  }

  const returnUrl = new URL(window.location.href);
  returnUrl.searchParams.set('checkout', 'success');
  returnUrl.searchParams.set('session_id', sessionId);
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
    returnUrl: returnUrl.href,
    onComplete,
    onError,
  })));
  return () => root.unmount();
}
