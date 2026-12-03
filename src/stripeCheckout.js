import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { loadStripe } from '@stripe/stripe-js';
import {
  CheckoutElementsProvider,
  PaymentElement,
  useCheckoutElements,
} from '@stripe/react-stripe-js/checkout';

const publishableKey = import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY;
const stripePromise = publishableKey ? loadStripe(publishableKey) : null;

export function isStripeCheckoutConfigured() {
  return Boolean(publishableKey && stripePromise);
}

function CheckoutForm({ amount, returnUrl, onComplete, onError }) {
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
    className: 'btn green wide',
    type: 'submit',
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
  React.createElement('span', null, submitting ? 'Confirming payment…' : `Pay Now ${amount}`)));
}

export function mountStripeCheckout(container, {
  clientSecret,
  amount,
  sessionId,
  onComplete,
  onError,
}) {
  if (!isStripeCheckoutConfigured()) {
    throw new Error('Stripe checkout is not configured. Add VITE_STRIPE_PUBLISHABLE_KEY to the local and Vercel environment.');
  }
  if (!container || typeof clientSecret !== 'string' || typeof sessionId !== 'string') {
    throw new Error('The secure payment form could not be initialized. Please restart checkout.');
  }

  const returnUrl = new URL(window.location.href);
  returnUrl.searchParams.set('checkout', 'success');
  returnUrl.searchParams.set('session_id', sessionId);
  const root = createRoot(container);
  root.render(React.createElement(CheckoutElementsProvider, {
    stripe: stripePromise,
    options: {
      clientSecret,
      elementsOptions: {
        appearance: {
          theme: 'stripe',
          variables: {
            colorPrimary: '#2f7650',
            colorText: '#1e3024',
            colorDanger: '#9b3d2c',
            borderRadius: '10px',
            fontFamily: 'system-ui, sans-serif',
          },
        },
      },
    },
  }, React.createElement(CheckoutForm, {
    amount,
    returnUrl: returnUrl.href,
    onComplete,
    onError,
  })));
  return () => root.unmount();
}
