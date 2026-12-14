import { formatEmailTime, renderAccountActivityEmail } from './emailShell.js';

const ACTIVITY_COPY = {
  'sign-in': {
    subject: 'A sign-in to your Idilewa account',
    heading: 'You signed in to Idilewa',
    message: 'Your Idilewa account was just signed in to. If this was you, no action is needed.',
    ctaLabel: 'Open Idilewa',
  },
  'sign-out': {
    subject: 'You signed out of Idilewa',
    heading: 'You signed out of Idilewa',
    message: 'Your Idilewa account was just signed out of on this device.',
    ctaLabel: 'Open Idilewa',
  },
  'sign-up': {
    subject: 'Your Idilewa account was created',
    heading: 'You created an Idilewa account',
    message: 'Your Idilewa account was just created. If this was you, no action is needed.',
    ctaLabel: 'Start learning',
  },
  'password-reset': {
    subject: 'Your Idilewa password was updated',
    heading: 'Your password was updated',
    message: 'Your Idilewa account password was just updated. If this was you, no action is needed.',
    ctaLabel: 'Sign in to Idilewa',
  },
};

function originFromLogoUrl(logoUrl) {
  try {
    return new URL(logoUrl).origin;
  } catch {
    return 'https://idilewa.com';
  }
}

export function createAuthActivityEmail({ event, logoUrl, timestamp }) {
  const copy = ACTIVITY_COPY[event];
  const eventDate = new Date(timestamp);
  if (!copy || !Number.isFinite(eventDate.getTime())) {
    throw new Error('A supported authentication event and timestamp are required.');
  }
  const time = formatEmailTime(eventDate.toISOString());
  const site = originFromLogoUrl(logoUrl);
  const { html, text } = renderAccountActivityEmail({
    heading: copy.heading,
    message: copy.message,
    timeLabel: time.label,
    isoTime: time.iso,
    logoUrl,
    ctaUrl: site,
    ctaLabel: copy.ctaLabel,
  });
  return { subject: copy.subject, text, html };
}
