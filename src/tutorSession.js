export const SESSION_EXPIRED_CODE = 'idilewa-session-expired';

export function createSessionExpiredError(cause) {
  const error = new Error('Your session ended. Sign in again to continue.', { cause });
  error.code = SESSION_EXPIRED_CODE;
  return error;
}

export function isSessionExpiredError(error) {
  return Boolean(error) && error.code === SESSION_EXPIRED_CODE;
}

/**
 * A missing refresh token, a rejected token (400/401) or an explicit session
 * message means the saved sign-in is over. A network or server failure does
 * not, so the cached tutor profile must survive it.
 */
export function isSessionGoneError(error) {
  if (!error) return true;
  const status = Number(error.status || 0);
  if (status === 400 || status === 401) return true;
  const message = String(error.message || '').toLowerCase();
  return message.includes('refresh token') || message.includes('session');
}

/**
 * The server only demands an AAL2 token when the account has a verified
 * second factor. The browser must use the same rule; otherwise a tutor without
 * two-step verification can never start a Zoom meeting.
 */
export function hasVerifiedMfaFactor(data) {
  const factors = [...(data?.all || []), ...(data?.totp || [])];
  return factors.some((factor) => factor?.status === 'verified');
}
