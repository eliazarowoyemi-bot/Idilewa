import { createClient } from '@supabase/supabase-js';
import { normalizeEducatorProfile } from './educatorProfile.js';
import { isTutorAvatarPreset } from './tutorAvatars.js';
import { AUTH_USER_STORAGE_KEY, notifyAuthStateChanged } from './authState.js';
import { createSessionExpiredError, hasVerifiedMfaFactor, isSessionGoneError } from './tutorSession.js';

export { normalizeEducatorProfile } from './educatorProfile.js';
export { SESSION_EXPIRED_CODE, isSessionExpiredError } from './tutorSession.js';

function readEnvValue(...names) {
  const clientEnv = {
    VITE_SUPABASE_URL: import.meta.env?.VITE_SUPABASE_URL,
    VITE_SUPABASE_PROJECT_URL: import.meta.env?.VITE_SUPABASE_PROJECT_URL,
    VITE_SUPABASE_ANON_KEY: import.meta.env?.VITE_SUPABASE_ANON_KEY,
    SUPABASE_URL: import.meta.env?.SUPABASE_URL,
    SUPABASE_PUBLIC_URL: import.meta.env?.SUPABASE_PUBLIC_URL,
    SUPABASE_ANON_KEY: import.meta.env?.SUPABASE_ANON_KEY,
    NEXT_PUBLIC_SUPABASE_URL: import.meta.env?.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: import.meta.env?.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  };
  for (const name of names) {
    const value = clientEnv[name];
    if (typeof value === 'string' && value.trim()) {
      return value.trim();
    }
  }
  return '';
}

function normalizeSupabaseUrl(value) {
  const candidate = typeof value === 'string' ? value.trim() : '';
  if (!candidate) return '';
  try {
    const url = new URL(candidate);
    if (!['http:', 'https:'].includes(url.protocol)) return '';
    return `${url.origin}${url.pathname.replace(/\/+$/, '')}`;
  } catch {
    return '';
  }
}

/**
 * Public, RLS-protected client configuration.
 *
 * These two values ship to every browser by design (the anon key is the public
 * API key; row-level security enforces access), so they are safe to keep here.
 * They exist as a fallback because a deployment build without SUPABASE_URL /
 * SUPABASE_ANON_KEY left isSupabaseConfigured false, which silently disabled
 * sign-up and sign-in on the live site. The service-role key must never appear
 * in this file.
 */
const PUBLIC_SUPABASE_FALLBACK = Object.freeze({
  url: "https://jimiykxrjetomvpeoaeu.supabase.co",
  anonKey: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImppbWl5a3hyamV0b212cGVvYWV1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTIyMTY4MTQsImV4cCI6MjEwNzc5MjgxNH0.RPeP1kqoLMFRMzVKykWtrrL1yUEkiVdTT6EbrdyHsqc",
});

const supabaseUrl = normalizeSupabaseUrl(readEnvValue(
  'VITE_SUPABASE_URL',
  'VITE_SUPABASE_PROJECT_URL',
  'SUPABASE_URL',
  'SUPABASE_PUBLIC_URL',
  'NEXT_PUBLIC_SUPABASE_URL',
))
  || PUBLIC_SUPABASE_FALLBACK.url;
const supabaseAnonKey = readEnvValue('VITE_SUPABASE_ANON_KEY', 'SUPABASE_ANON_KEY', 'NEXT_PUBLIC_SUPABASE_ANON_KEY')
  || PUBLIC_SUPABASE_FALLBACK.anonKey;

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);
export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      flowType: 'pkce',
    },
  })
  : null;

let googleProviderEnabled = null;
let googleProviderProbe = null;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Supabase publishes which social providers a project has enabled. Google OAuth
 * is optional for Idilewa, so a "Continue with Google" button must never be shown
 * when the provider is switched off: it can only end in an error message.
 */
export async function isGoogleAuthEnabled(fetchImpl = globalThis.fetch) {
  if (googleProviderEnabled !== null) return googleProviderEnabled;
  if (!isSupabaseConfigured) {
    googleProviderEnabled = false;
    return false;
  }
  if (!googleProviderProbe) {
    googleProviderProbe = (async () => {
      try {
        const response = await fetchImpl(`${supabaseUrl}/auth/v1/settings`, {
          headers: { apikey: supabaseAnonKey, Accept: 'application/json' },
          signal: AbortSignal.timeout(8000),
        });
        if (!response.ok) return false;
        const settings = await response.json();
        return settings?.external?.google === true;
      } catch {
        return false;
      }
    })().then((enabled) => {
      googleProviderEnabled = enabled;
      return enabled;
    });
  }
  return googleProviderProbe;
}

const LOCAL_STORAGE_KEY_USER = AUTH_USER_STORAGE_KEY;
const LOCAL_STORAGE_KEY_PROGRESS = 'idilewa_db_progress';
const LOCAL_STORAGE_KEY_CODE = 'idilewa_db_code';
const LOCAL_STORAGE_KEY_VOICE = 'idilewa_db_voice';
const SESSION_STORAGE_KEY_TUTOR_GOOGLE_SIGNUP = 'idilewa_tutor_google_signup';
const SESSION_STORAGE_KEY_PARENT_GOOGLE_PHONE = 'idilewa_parent_google_phone';
const TUTOR_PROFILE_MEDIA_BUCKET = 'tutor-profile-media';
const TUTOR_PROFILE_IMAGE_MAX_BYTES = 2 * 1024 * 1024;
let authStateSubscription = null;

function getLocalItem(key, fallback = []) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (error) {
    throw new Error(`Could not read saved browser data (${key}).`, { cause: error });
  }
}

function setLocalItem(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (error) {
    throw new Error(`Could not save browser data (${key}).`, { cause: error });
  }
  if (key === LOCAL_STORAGE_KEY_USER) notifyAuthStateChanged();
}

function requireSupabase() {
  if (!supabase) throw new Error('Account storage is not configured.');
  return supabase;
}

function isAuthenticatedUserId(userId) {
  return typeof userId === 'string' && userId.length > 0 && !userId.startsWith('usr_') && userId !== 'anonymous';
}

function requirePersistedResult(data, error, message) {
  if (error) throw new Error(message, { cause: error });
  if (!data) throw new Error(message);
  return data;
}

export function normalizeAuthError(error, operation) {
  const code = typeof error?.code === 'string' ? error.code.toLowerCase() : '';
  const message = typeof error?.message === 'string' ? error.message.toLowerCase() : '';
  const status = Number(error?.status);
  const withCode = (text) => /^[a-z0-9_-]{1,80}$/.test(code)
    ? `${text} (Supabase error code: ${code})`
    : text;

  if (code === 'email_not_confirmed' || /email.*not confirmed/.test(message)) {
    return withCode('Confirm your email using the link we sent before signing in. You can request a new confirmation link below.');
  }
  if (code === 'invalid_credentials' || /invalid login credentials|invalid password/.test(message)) {
    // The raw Supabase code stays out of the UI: it means "wrong password" to
    // everyone except a developer, and it used to be appended to this sentence.
    return 'That email and password do not match an account. Check the password, or choose Forgot password to set a new one.';
  }
  if (code === 'user_already_exists' || /user already registered|already registered/.test(message)) {
    return withCode('An account may already use this email. Sign in or use Forgot password to recover access.');
  }
  if (code === 'weak_password' || /password.*(too short|at least|weak)/.test(message)) {
    return withCode('Choose a stronger password that meets the requirements shown on the form.');
  }
  if (/over_.*rate|rate limit|too many requests/.test(`${code} ${message}`)) {
    return withCode('Too many attempts. Wait a little before trying again.');
  }
  if (operation === 'password-recovery' && (code === 'otp_expired' || /token.*(expired|invalid)|invalid.*token/.test(message))) {
    return withCode('That recovery code is invalid or has expired. Request a new code and try again.');
  }
  if (operation === 'password-reset' && status >= 500) {
    return withCode('We could not send your password reset email right now. Please try again shortly.');
  }
  if (operation === 'signup' && status >= 500) {
    return withCode('Your account could not be created because profile setup failed. Please try again later or contact Idilewa support.');
  }
  if (status === 502 || status === 503 || status >= 500) {
    return withCode('The account service is temporarily unavailable. Please try again shortly.');
  }
  if (error instanceof TypeError || /failed to fetch|networkerror/.test(message)) {
    if (operation === 'password-reset') {
      return withCode('We could not reach the password recovery service. Check your connection and try again.');
    }
    return withCode('Could not reach the account service. Check your connection and try again.');
  }
  return withCode(typeof error?.message === 'string' && error.message.trim()
    ? error.message
    : 'Authentication failed. Please try again.');
}

export function accountRoleMatches(expectedRole, accountRole) {
  return !expectedRole
    || accountRole === expectedRole
    || (expectedRole === 'parent' && accountRole === 'adult');
}

export function isSignupPasswordValid(password) {
  return typeof password === 'string'
    && password.length >= 12
    && password.length <= 128
    && /[a-z]/.test(password)
    && /[A-Z]/.test(password)
    && /\d/.test(password)
    && /[^A-Za-z0-9\s]/.test(password);
}

function mapProgress(row) {
  return {
    id: row.id,
    userId: row.user_id,
    lessonType: row.lesson_type,
    lessonId: row.lesson_id,
    meta: row.meta || {},
    completedAt: row.completed_at,
  };
}

function mapCodeSubmission(row) {
  return {
    id: row.id,
    userId: row.user_id,
    title: row.title || 'Koodu Yorùbá Titun',
    code: row.code,
    output: row.output || '',
    language: row.language || 'yorubascript',
    createdAt: row.created_at,
  };
}

function mapVoiceRecord(row) {
  return {
    id: row.id,
    userId: row.user_id,
    text: row.text,
    targetLang: row.target_lang,
    audioScore: row.audio_score,
    pitchHz: row.pitch_hz,
    lessonId: row.lesson_id || '',
    createdAt: row.created_at,
  };
}

export function normalizePhoneNumber(value) {
  const cleaned = String(value || '').trim().replace(/[\s().-]/g, '');
  return /^\+?[0-9]{7,24}$/.test(cleaned) ? cleaned : '';
}

function mapAuthUser(authUser, metadata = authUser.user_metadata || {}) {
  return {
    id: authUser.id,
    email: authUser.email,
    name: metadata.name || authUser.email?.split('@')[0] || '',
    phone: metadata.phone || '',
    role: metadata.role || 'adult',
    country: metadata.country || '',
    timeZone: metadata.time_zone || '',
    teachingSubject: metadata.teaching_subject || '',
    teachingExperience: metadata.teaching_experience || '',
    qualifications: metadata.qualifications || '',
    avatar: metadata.avatar_url || '',
    profileAvatarPath: metadata.profile_avatar_path || '',
    profileBackgroundPath: metadata.profile_background_path || '',
    bio: metadata.bio || '',
    teachingFocus: metadata.teaching_focus || '',
    teachingLanguage: metadata.teaching_language || '',
    learning_goal: metadata.learning_goal || '',
    learning_language: metadata.learning_language || 'yoruba',
    learning_level: metadata.learning_level || 'beginner',
    interests: Array.isArray(metadata.interests) ? metadata.interests : [],
    points: Number.isFinite(metadata.points) ? metadata.points : 0,
    streak: Number.isFinite(metadata.streak) ? metadata.streak : 0,
    createdAt: authUser.created_at || new Date().toISOString(),
  };
}

async function loadAccountProfile(client, authUser) {
  const { data: profile, error } = await client
    .from('profiles')
    .select('name, role, avatar_url, profile_avatar_path, profile_background_path, bio, teaching_focus, teaching_language, points, streak, parent_consent_request_id, phone')
    .eq('id', authUser.id)
    .maybeSingle();
  if (error) throw new Error('Your account profile could not be loaded.', { cause: error });
  if (!profile) throw new Error('Your account profile is missing. Contact support before continuing.');
  if (profile.role === 'child') {
    const { data: guardianApproved, error: guardianError } = await client.rpc('child_guardian_is_approved');
    if (guardianError) {
      throw new Error('Child guardian approval could not be confirmed. Please try again later.', { cause: guardianError });
    }
    if (guardianApproved !== true || !profile.parent_consent_request_id) {
      throw new Error('A parent or guardian must approve this child account before sign-in.');
    }
  }
  return mapAuthUser(authUser, {
    ...authUser.user_metadata,
    ...profile,
    bio: profile.bio || authUser.user_metadata?.bio || '',
    avatar_url: profile.avatar_url || authUser.user_metadata?.avatar_url,
  });
}

async function requestAuthEmailCode(email, purpose) {
  if (!['password-reset', 'recovery'].includes(purpose)) {
    throw new Error('Email codes are only available for password recovery.');
  }
  let response;
  try {
    response = await fetch('/api/auth/welcome?action=email-code', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ email: email.toLowerCase().trim(), purpose }),
      signal: AbortSignal.timeout(12_000),
    });
  } catch (error) {
    throw new Error(normalizeAuthError(error, 'password-reset'), { cause: error });
  }
  let result;
  try {
    result = await response.json();
  } catch (error) {
    throw new Error('The email-code service returned an invalid response.', { cause: error });
  }
  if (!response.ok) {
    throw new Error(typeof result?.error === 'string' ? result.error : 'The code email could not be sent. Please try again.');
  }
}

export async function signUp({
  email,
  password,
  name,
  phone = '',
  role = 'child',
  guardianAccessRequestId,
  educatorProfile,
  redirectRoute = 'index',
}) {
  const client = requireSupabase();
  if (!['child', 'adult', 'parent', 'educator'].includes(role)) {
    throw new Error('Choose a supported account type before creating an account.');
  }
  if (!isSignupPasswordValid(password)) {
    throw new Error('Use 12–128 characters with uppercase and lowercase letters, a number, and a symbol.');
  }
  if (role === 'child' && !guardianAccessRequestId) {
    throw new Error('A child account can only be created by a parent or guardian. Ask your parent to sign you up.');
  }
  if (role === 'child' && !/^[0-9a-f-]{36}$/i.test(guardianAccessRequestId)) {
    throw new Error('A verified guardian approval is required before creating a child account.');
  }
  const normalizedEducatorProfile = role === 'educator'
    ? normalizeEducatorProfile(educatorProfile)
    : null;
  if (!['index', 'profile', 'tutor-login', 'tutor-dashboard', 'tutor-profile', 'parent-dashboard'].includes(redirectRoute)) {
    throw new Error('Choose A Supported Destination For The Account Confirmation Link.');
  }
  const normalizedEmail = email.toLowerCase().trim();
  const normalizedPhone = normalizePhoneNumber(phone);
  if (String(phone || '').trim() && !normalizedPhone) {
    throw new Error('Enter a valid phone number.');
  }
  if (role !== 'child' && !normalizedPhone) {
    throw new Error('Enter a phone number so we can reach you about your account.');
  }
  const duplicateEmailMessage = role === 'educator'
    ? 'This Email Already Has An Ìdíléwa Account. To Keep Family And Tutor Accounts Separate, Use A Different Email Address For Tutor Registration. If You Already Created A Tutor Account With This Email, Choose Tutor Sign In.'
    : 'Could Not Create An Account With This Email. If You Already Registered, Sign In Or Use Forgot Password.';
  const userName = (typeof name === 'string' ? name.trim().slice(0, 80) : '')
    || normalizedEmail.split('@')[0];
  const { data, error } = await client.auth.signUp({
    email: normalizedEmail,
    password,
    options: {
      data: {
        name: userName,
        role,
        ...(normalizedPhone ? { phone: normalizedPhone } : {}),
        ...(role === 'child' && guardianAccessRequestId ? { guardian_access_request_id: guardianAccessRequestId } : {}),
        ...(role === 'educator' ? {
          country: normalizedEducatorProfile.country,
          time_zone: normalizedEducatorProfile.timeZone,
          ...(normalizedEducatorProfile.gender ? { gender: normalizedEducatorProfile.gender } : {}),
          teaching_subject: normalizedEducatorProfile.teachingSubject,
          teaching_experience: normalizedEducatorProfile.teachingExperience,
          qualifications: normalizedEducatorProfile.qualifications,
          safeguarding_accepted_at: new Date().toISOString(),
        } : {}),
      },
      emailRedirectTo: new URL(`/auth-callback.html?next=${encodeURIComponent(redirectRoute)}`, window.location.origin).toString(),
    },
  });
  if (error) {
    const message = normalizeAuthError(error, 'signup');
    if (role === 'educator' && message.startsWith('An account may already use this email.')) {
      throw new Error(duplicateEmailMessage, { cause: error });
    }
    throw new Error(message, { cause: error });
  }
  if (!data?.user) throw new Error('The authentication service did not return an account.');
  if (Array.isArray(data.user.identities) && data.user.identities.length === 0) {
    throw new Error(duplicateEmailMessage);
  }

  let welcomeEmailError = '';
  if (data.session) {
    try {
      const response = await fetch('/api/auth/welcome', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ userId: data.user.id }),
      });
      const result = await response.json();
      if (!response.ok) {
        welcomeEmailError = typeof result?.error === 'string'
          ? result.error
          : 'Your account is ready, but the welcome email could not be sent.';
      }
    } catch (error) {
      welcomeEmailError = error instanceof Error
        ? `Your account is ready, but the welcome email could not be sent: ${error.message}`
        : 'Your account is ready, but the welcome email could not be sent.';
    }
  }

  let userRecord = mapAuthUser(data.user, { ...data.user.user_metadata, name: userName, role });
  try {
    if (data.session) userRecord = await loadAccountProfile(client, data.user);
  } catch (profileError) {
    const { error: signOutError } = await client.auth.signOut({ scope: 'local' });
    if (signOutError) {
      throw new Error('The account profile could not be loaded and its session could not be cleared.', { cause: signOutError });
    }
    throw profileError;
  }
  if (data.session) {
    setLocalItem(LOCAL_STORAGE_KEY_USER, userRecord);
    // Analytics must never delay the hand-off to the dashboard. The server
    // records a recent sign-in from the dashboard request if the beacon is lost.
    void sendActivityEvent(
      'auth.signup',
      { method: 'password', role: userRecord.role },
      data.session.access_token,
      { timeoutMs: 3000 },
    );
  }
  return {
    user: userRecord,
    session: data.session,
    confirmationRequired: !data.session,
    error: null,
    welcomeEmailError,
  };
}

export function prepareEducatorGoogleSignup({
  educatorProfile,
  firstName,
  lastName,
  phone = '',
}) {
  const normalizedFirstName = typeof firstName === 'string' ? firstName.trim() : '';
  const normalizedLastName = typeof lastName === 'string' ? lastName.trim() : '';
  const normalizedPhone = normalizePhoneNumber(phone);
  if (!normalizedFirstName || normalizedFirstName.length > 40
    || !normalizedLastName || normalizedLastName.length > 40) {
    throw new Error('Enter a first and last name using no more than 40 characters each.');
  }
  if (!normalizedPhone) throw new Error('Enter a phone number so families can reach you about lessons.');
  const profile = normalizeEducatorProfile(educatorProfile);
  const pendingSignup = {
    profile,
    firstName: normalizedFirstName,
    lastName: normalizedLastName,
    phone: normalizedPhone,
    createdAt: Date.now(),
  };
  try {
    sessionStorage.setItem(SESSION_STORAGE_KEY_TUTOR_GOOGLE_SIGNUP, JSON.stringify(pendingSignup));
  } catch (error) {
    throw new Error('Your tutor signup details could not be saved for Google sign-in. Please enable session storage and try again.', { cause: error });
  }
  return pendingSignup;
}

export async function beginEducatorGoogleSignup({
  educatorProfile,
  firstName,
  lastName,
  phone = '',
  returnToHomepage = false,
}) {
  prepareEducatorGoogleSignup({ educatorProfile, firstName, lastName, phone });
  try {
    await signInWithGoogle({ redirectRoute: 'tutor-login', returnToHomepage });
  } catch (error) {
    clearPendingEducatorGoogleSignup();
    throw error;
  }
}

export async function signInWithGoogle({
  redirectRoute = 'tutor-login',
  returnToHomepage = false,
} = {}) {
  const client = requireSupabase();
  if (!['tutor-login', 'parent-signup'].includes(redirectRoute)) {
    throw new Error('Choose a supported destination for Google sign-in.');
  }
  const redirectUrl = new URL(`/auth-callback.html?next=${encodeURIComponent(redirectRoute)}`, window.location.origin);
  if (returnToHomepage === true) redirectUrl.searchParams.set('returnTo', 'index');
  const { data, error } = await client.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: redirectUrl.toString(),
      queryParams: { prompt: 'select_account' },
    },
  });
  if (error) throw new Error('Google sign-in could not be started. Check that Google is enabled for Idilewa and try again.', { cause: error });
  if (!data?.url) throw new Error('Google sign-in did not return a secure redirect. Please try again.');
}

export function prepareParentGoogleSignup({ phone = '' } = {}) {
  const normalized = normalizePhoneNumber(phone);
  if (!normalized) throw new Error('Enter a phone number so we can reach you about your account.');
  try {
    sessionStorage.setItem(SESSION_STORAGE_KEY_PARENT_GOOGLE_PHONE, JSON.stringify({
      phone: normalized,
      createdAt: Date.now(),
    }));
  } catch (error) {
    throw new Error('Your parent signup details could not be saved for Google sign-in. Please enable session storage and try again.', { cause: error });
  }
}

export function getPendingParentGoogleSignup() {
  let raw;
  try {
    raw = sessionStorage.getItem(SESSION_STORAGE_KEY_PARENT_GOOGLE_PHONE);
  } catch (error) {
    throw new Error('Your pending Google parent signup could not be read.', { cause: error });
  }
  if (!raw) return null;
  let pending;
  try {
    pending = JSON.parse(raw);
  } catch (error) {
    clearPendingParentGoogleSignup();
    throw new Error('Your pending Google parent signup is invalid. Please start again.', { cause: error });
  }
  const valid = pending
    && typeof pending === 'object'
    && typeof pending.createdAt === 'number'
    && Date.now() - pending.createdAt >= 0
    && Date.now() - pending.createdAt <= 15 * 60 * 1000
    && Boolean(normalizePhoneNumber(pending.phone));
  if (!valid) {
    clearPendingParentGoogleSignup();
    return null;
  }
  return { phone: normalizePhoneNumber(pending.phone) };
}

export function clearPendingParentGoogleSignup() {
  try {
    sessionStorage.removeItem(SESSION_STORAGE_KEY_PARENT_GOOGLE_PHONE);
  } catch {
    // The redirect still works; a stale number is harmless.
  }
}

export async function completeParentGoogleSignup({ accessToken, phone = '' }) {
  if (typeof accessToken !== 'string' || !accessToken.trim()) {
    throw new Error('Your Google session could not be verified. Please sign in again.');
  }
  const normalizedPhone = normalizePhoneNumber(phone);
  if (!normalizedPhone) throw new Error('Enter a phone number before completing parent signup.');
  const response = await fetch('/api/auth/welcome?action=complete-google-signup', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ phone: normalizedPhone }),
    cache: 'no-store',
  });
  let result;
  try {
    result = await response.json();
  } catch (error) {
    throw new Error('The parent signup service returned an invalid response.', { cause: error });
  }
  if (!response.ok) {
    throw new Error(typeof result?.error === 'string' ? result.error : 'Your Google parent signup could not be completed.');
  }
  if (result?.role !== 'parent') {
    throw new Error('The parent signup service did not confirm your parent account.');
  }
}

export function getPendingEducatorGoogleSignup() {
  let raw;
  try {
    raw = sessionStorage.getItem(SESSION_STORAGE_KEY_TUTOR_GOOGLE_SIGNUP);
  } catch (error) {
    throw new Error('Your pending Google tutor signup could not be read.', { cause: error });
  }
  if (!raw) return null;
  let pendingSignup;
  try {
    pendingSignup = JSON.parse(raw);
  } catch (error) {
    clearPendingEducatorGoogleSignup();
    throw new Error('Your pending Google tutor signup is invalid. Please start again.', { cause: error });
  }
  const valid = pendingSignup && typeof pendingSignup === 'object'
    && typeof pendingSignup.createdAt === 'number'
    && Date.now() - pendingSignup.createdAt >= 0
    && Date.now() - pendingSignup.createdAt <= 15 * 60 * 1000
    && typeof pendingSignup.firstName === 'string'
    && typeof pendingSignup.lastName === 'string';
  if (!valid) {
    clearPendingEducatorGoogleSignup();
    return null;
  }
  return {
    profile: normalizeEducatorProfile(pendingSignup.profile),
    firstName: pendingSignup.firstName,
    lastName: pendingSignup.lastName,
  };
}

export function clearPendingEducatorGoogleSignup() {
  try {
    sessionStorage.removeItem(SESSION_STORAGE_KEY_TUTOR_GOOGLE_SIGNUP);
  } catch (error) {
    throw new Error('Your pending Google tutor signup could not be cleared.', { cause: error });
  }
}

export async function completeEducatorGoogleSignup({ accessToken, educatorProfile, firstName, lastName, phone = '' }) {
  if (typeof accessToken !== 'string' || !accessToken.trim()) {
    throw new Error('Your Google session could not be verified. Please sign in again.');
  }
  const response = await fetch('/api/educator/verify-invite?action=complete-google-signup', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      educatorProfile: normalizeEducatorProfile(educatorProfile),
      firstName,
      lastName,
      phone,
      safeguardingAccepted: true,
    }),
  });
  let result;
  try {
    result = await response.json();
  } catch (error) {
    throw new Error('The tutor signup service returned an invalid response.', { cause: error });
  }
  if (!response.ok) {
    throw new Error(typeof result?.error === 'string' ? result.error : 'Your Google tutor signup could not be completed.');
  }
  if (result?.role !== 'educator' && result?.role !== 'tutor') {
    throw new Error('The tutor signup service did not confirm your educator account.');
  }
}

export async function resendSignupConfirmation(email) {
  const client = requireSupabase();
  const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    throw new Error('Enter a valid email address before requesting a new confirmation link.');
  }
  const { error } = await client.auth.resend({
    type: 'signup',
    email: normalizedEmail,
    options: {
      emailRedirectTo: new URL('/auth-callback.html?next=index', window.location.origin).toString(),
    },
  });
  if (error) throw new Error(normalizeAuthError(error, 'resend'), { cause: error });
}

export async function restoreAuthSession() {
  const client = requireSupabase();
  const { data, error } = await client.auth.getSession();
  if (error) throw new Error('Your saved sign-in session could not be checked.', { cause: error });
  if (!authStateSubscription) {
    const { data: authState } = client.auth.onAuthStateChange((event) => {
      if (event !== 'SIGNED_OUT') return;
      try {
        localStorage.removeItem(LOCAL_STORAGE_KEY_USER);
        notifyAuthStateChanged();
      } catch (storageError) {
        console.error('The signed-out account cache could not be cleared.', storageError);
      }
    });
    authStateSubscription = authState.subscription;
  }
  if (!data.session?.user) {
    localStorage.removeItem(LOCAL_STORAGE_KEY_USER);
    notifyAuthStateChanged();
    return null;
  }

  try {
    const userRecord = await loadAccountProfile(client, data.session.user);
    setLocalItem(LOCAL_STORAGE_KEY_USER, userRecord);
    return userRecord;
  } catch (profileError) {
    const { error: signOutError } = await client.auth.signOut({ scope: 'local' });
    if (signOutError) {
      throw new Error('Your account profile could not be restored and the local session could not be cleared.', { cause: signOutError });
    }
    localStorage.removeItem(LOCAL_STORAGE_KEY_USER);
    notifyAuthStateChanged();
    throw profileError;
  }
}

/**
 * Supabase returns callback values in the query string for PKCE links and in the
 * hash for implicit links. A recovery link sent by this app also carries
 * token_hash, which verifies without a PKCE verifier and therefore works when the
 * email is opened on a different device from the one that asked for it.
 */
export function readAuthCallbackParams(callbackUrl) {
  const url = new URL(callbackUrl);
  const hashParams = new URLSearchParams(url.hash.replace(/^#/, ''));
  return {
    type: url.searchParams.get('type') || hashParams.get('type') || '',
    code: url.searchParams.get('code') || hashParams.get('code') || '',
    tokenHash: url.searchParams.get('token_hash') || hashParams.get('token_hash') || '',
    error: url.searchParams.get('error_description')
      || hashParams.get('error_description')
      || url.searchParams.get('error')
      || hashParams.get('error')
      || '',
  };
}

export async function completeAuthCallback(callbackUrl = window.location.href) {
  const client = requireSupabase();
  const { type, code, tokenHash, error: callbackError } = readAuthCallbackParams(callbackUrl);
  if (callbackError) throw new Error(callbackError);

  const { data: sessionData, error: sessionError } = await client.auth.getSession();
  if (sessionError) throw new Error('The sign-in link could not be checked.', { cause: sessionError });
  let session = sessionData.session;
  if (!session && code) {
    const { data, error } = await client.auth.exchangeCodeForSession(code);
    if (error) throw new Error(normalizeAuthError(error, 'callback'), { cause: error });
    session = data.session;
  }
  // The emailed token decides which account is being recovered, so it wins over
  // any session already open in this browser (a shared family phone, say).
  if (tokenHash) {
    const { data, error } = await client.auth.verifyOtp({ token_hash: tokenHash, type: 'recovery' });
    if (error) throw new Error(normalizeAuthError(error, 'password-recovery'), { cause: error });
    session = data.session;
  }
  if (!session?.user) {
    throw new Error('This sign-in link is invalid or has expired. Request a new link and try again.');
  }

  // Recovery only needs the session: the password is still to be chosen, and the
  // profile is loaded once the account signs in with its new password.
  if (type === 'recovery') return { user: null, session, type };

  const userRecord = await loadAccountProfile(client, session.user);
  setLocalItem(LOCAL_STORAGE_KEY_USER, userRecord);
  await sendActivityEvent(
    type === 'signup' ? 'auth.signup' : 'auth.signin',
    { method: 'link', type: type || 'link', role: userRecord.role },
    session.access_token,
    { timeoutMs: 3000 },
  );
  return {
    user: userRecord,
    session,
    type,
  };
}

export async function updateAccountPassword(password) {
  const client = requireSupabase();
  if (!isSignupPasswordValid(password)) {
    throw new Error('Use 12–128 characters with uppercase and lowercase letters, a number, and a symbol.');
  }
  const { data, error } = await client.auth.updateUser({ password });
  if (error) throw new Error(error.message, { cause: error });
  if (!data?.user) throw new Error('The authentication service did not confirm your new password.');
}

export async function requestPasswordReset(email) {
  const normalizedEmail = email.toLowerCase().trim();
  if (!EMAIL_PATTERN.test(normalizedEmail)) {
    throw new Error('Enter a valid account email address.');
  }
  await requestAuthEmailCode(normalizedEmail, 'recovery');
}

export async function verifyPasswordRecoveryCode(email, token) {
  const client = requireSupabase();
  const normalizedEmail = email.toLowerCase().trim();
  const normalizedToken = String(token || '').trim();
  if (!EMAIL_PATTERN.test(normalizedEmail)) {
    throw new Error('Enter a valid account email address.');
  }
  if (!/^\d{6,8}$/.test(normalizedToken)) {
    throw new Error('Enter the recovery code from your email.');
  }

  const { data, error } = await client.auth.verifyOtp({
    email: normalizedEmail,
    token: normalizedToken,
    type: 'recovery',
  });
  if (error) throw new Error(normalizeAuthError(error, 'password-recovery'), { cause: error });
  if (!data?.user || !data.session) {
    throw new Error('The recovery code could not be verified. Request a new code and try again.');
  }
  return data;
}

export async function signIn({ email, password, expectedRole }) {
  const client = requireSupabase();
  const normalizedEmail = email.toLowerCase().trim();
  const { data, error } = await client.auth.signInWithPassword({
    email: normalizedEmail,
    password,
  });
  if (error) throw new Error(normalizeAuthError(error, 'signin'), { cause: error });
  if (!data?.user || !data.session) throw new Error('The authentication service did not return a signed-in session.');

  let userRecord;
  try {
    userRecord = await loadAccountProfile(client, data.user);
    const roleMatches = accountRoleMatches(expectedRole, userRecord.role);
    if (expectedRole && !roleMatches) {
      const article = ['adult', 'educator'].includes(userRecord.role) ? 'an' : 'a';
      const message = expectedRole === 'educator' && ['parent', 'adult'].includes(userRecord.role)
        ? `This email belongs to ${userRecord.role === 'adult' ? 'an adult learner' : 'a parent'} account. Use a different email address to create a separate tutor account.`
        : `This email belongs to ${article} ${userRecord.role} account. Select the matching account type.`;
      throw new Error(message);
    }
  } catch (profileError) {
    const { error: signOutError } = await client.auth.signOut();
    if (signOutError) {
      throw new Error('Your account check failed and the sign-in session could not be cleared.', { cause: signOutError });
    }
    throw profileError instanceof Error && profileError.message.startsWith('This email belongs to ')
      ? profileError
      : new Error('Signed in, but your account profile could not be loaded. Confirm the Supabase migrations are applied.', { cause: profileError });
  }
  setLocalItem(LOCAL_STORAGE_KEY_USER, userRecord);
  // The sign-in handler navigates immediately. Send the beacon in the
  // background so a slow analytics write cannot hold the account closed.
  void sendActivityEvent('auth.signin', { method: 'password', role: userRecord.role }, data.session.access_token, { timeoutMs: 3000 });
  return { user: userRecord, session: data.session, error: null };
}

export async function signOut({ notify = true } = {}) {
  let authError = null;
  let activityEmailError = null;
  if (supabase) {
    if (notify) {
      try {
        const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
        if (sessionError) throw sessionError;
        if (sessionData.session?.access_token) {
          void sendActivityEvent('auth.signout', { reason: 'user' }, sessionData.session.access_token);
          await postAuthActivity('sign-out', sessionData.session.access_token);
        }
      } catch (error) {
        activityEmailError = error;
      }
    }
    try {
      const { error } = await supabase.auth.signOut({ scope: 'local' });
      authError = error;
    } catch (error) {
      authError = error;
    }
  }
  try {
    localStorage.removeItem(LOCAL_STORAGE_KEY_USER);
  } catch (error) {
    throw new Error('Signed out, but the local account cache could not be cleared.', { cause: error });
  }
  notifyAuthStateChanged();
  if (authError) {
    throw new Error('Signed out on this device, but Supabase could not confirm the session revocation.', { cause: authError });
  }
  return {
    signedOut: true,
    activityEmailError: activityEmailError instanceof Error
      ? activityEmailError.message
      : activityEmailError ? 'The Idilewa sign-out email could not be sent.' : '',
  };
}

/**
 * Sends one of the browser-owned activity events to the server. The endpoint
 * proves the bearer token and keeps the service role on the server; failures
 * are silent because analytics must never interrupt a lesson or payment.
 */
export async function sendActivityEvent(eventType, metadata = {}, accessToken = '', { timeoutMs = 6000 } = {}) {
  if (!isSupabaseConfigured) return false;
  let token = accessToken;
  if (!token) {
    try {
      const { data, error } = await supabase.auth.getSession();
      if (error) return false;
      token = data.session?.access_token || '';
    } catch {
      return false;
    }
  }
  if (!token) return false;
  let user = {};
  try {
    user = getCurrentUser() || {};
  } catch {
    // A non-browser caller can still send the token it already holds.
  }
  const route = typeof window !== 'undefined'
    ? `${window.location.pathname || '/'}${window.location.hash || ''}`
    : '';
  try {
    const response = await fetch('/api/dashboard/activity', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        eventType,
        actorRole: user.role || '',
        route,
        metadata,
        ...(metadata?.dedupeKey ? { dedupeKey: metadata.dedupeKey } : {}),
      }),
      keepalive: true,
      signal: AbortSignal.timeout(timeoutMs),
    });
    return response.ok;
  } catch {
    return false;
  }
}

const AUTH_ACTIVITY_FUNCTION_PATH = '/functions/v1/auth-activity';
let authActivityFunctionAvailable = true;

/**
 * Sends an account activity email through the Supabase Edge Function
 * `auth-activity` (Brevo). If that function is not deployed yet, the request
 * falls back to the existing Vercel endpoint so email never regresses to silence.
 */
async function postAuthActivity(event, accessToken) {
  if (authActivityFunctionAvailable) {
    try {
      const response = await fetch(`${supabaseUrl}${AUTH_ACTIVITY_FUNCTION_PATH}`, {
        method: 'POST',
        headers: {
          apikey: supabaseAnonKey,
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({ event }),
        signal: AbortSignal.timeout(10_000),
      });
      const result = await response.json().catch(() => null);
      if (response.ok) return;
      if (![404, 501, 503].includes(response.status)) {
        throw new Error(typeof result?.error === 'string'
          ? result.error
          : 'The Idilewa account activity email could not be sent.');
      }
      authActivityFunctionAvailable = false;
    } catch (error) {
      const networkFailure = error instanceof TypeError
        || /failed to fetch|networkerror|timed out|aborted/i.test(error?.message || '');
      if (!networkFailure) throw error;
      authActivityFunctionAvailable = false;
    }
  }

  const response = await fetch('/api/auth/welcome?action=activity', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ event }),
    signal: AbortSignal.timeout(8_000),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(typeof result?.error === 'string' ? result.error : 'The Idilewa sign-in email could not be sent.');
  }
}

export async function sendAuthActivityEmail(event) {
  if (!['sign-in', 'sign-out', 'sign-up', 'password-reset'].includes(event)) {
    throw new Error('The authentication activity is not supported.');
  }
  const accessToken = await getSessionAccessToken();
  await postAuthActivity(event, accessToken);
}

export function getCurrentUser() {
  return getLocalItem(LOCAL_STORAGE_KEY_USER, null);
}

function clearStaleAuthUser() {
  try {
    localStorage.removeItem(LOCAL_STORAGE_KEY_USER);
    notifyAuthStateChanged();
  } catch (error) {
    console.error('The expired sign-in cache could not be cleared.', error);
  }
}

export async function getSessionAccessToken() {
  const client = requireSupabase();
  const { data, error } = await client.auth.getSession();
  if (error) throw new Error('Your sign-in session could not be checked.', { cause: error });
  if (data.session?.access_token) return data.session.access_token;

  // The browser can keep a signed-in tutor profile after the access token has
  // gone. Try one silent refresh before asking the tutor to sign in again.
  const { data: refreshed, error: refreshError } = await client.auth.refreshSession();
  if (refreshed?.session?.access_token) return refreshed.session.access_token;

  if (isSessionGoneError(refreshError)) clearStaleAuthUser();
  throw createSessionExpiredError(refreshError);
}

export async function getOptionalSessionAccessToken() {
  if (!supabase) return '';
  const { data, error } = await supabase.auth.getSession();
  if (error) throw new Error('Your sign-in session could not be checked.', { cause: error });
  return data.session?.access_token || '';
}

export async function getSessionAal() {
  const token = await getSessionAccessToken();
  try {
    const payload = token.split('.')[1];
    const normalized = payload.replace(/-/g, '+').replace(/_/g, '/');
    const decoded = JSON.parse(atob(normalized));
    return decoded?.aal || 'aal1';
  } catch {
    return 'aal1';
  }
}

export async function ensureAal2Session() {
  const client = requireSupabase();
  let hasVerifiedFactor = false;
  try {
    const { data } = await client.auth.mfa.listFactors();
    hasVerifiedFactor = hasVerifiedMfaFactor(data);
  } catch (error) {
    // The server checks two-step verification again, so a failed factor lookup
    // must not block a tutor who can otherwise use the dashboard.
    console.warn('[auth] The two-step verification factors could not be checked.', error);
  }
  if (!hasVerifiedFactor) return true;
  let aal = await getSessionAal();
  if (aal === 'aal2') return true;
  await client.auth.refreshSession();
  aal = await getSessionAal();
  if (aal !== 'aal2') {
    throw new Error('Complete two-step verification to use the tutor dashboard.');
  }
  return true;
}

/**
 * Send an authenticated tutor request. If the server reports an expired
 * session, refresh once and retry before asking the tutor to sign in again.
 */
async function fetchWithSession(url, init = {}) {
  const send = async (token) => fetch(url, {
    ...init,
    headers: { ...(init.headers || {}), Authorization: `Bearer ${token}` },
  });

  let response = await send(await getSessionAccessToken());
  if (response.status !== 401) return response;

  const client = requireSupabase();
  const { data } = await client.auth.refreshSession();
  if (data?.session?.access_token) {
    response = await send(data.session.access_token);
    if (response.status !== 401) return response;
  }
  clearStaleAuthUser();
  throw createSessionExpiredError();
}

export async function getRoleDashboard(endpoint) {
  const response = await fetchWithSession(endpoint, {
    headers: { Accept: 'application/json' },
    cache: 'no-store',
  });
  let result;
  try {
    result = await response.json();
  } catch (error) {
    throw new Error('The dashboard returned an invalid response.', { cause: error });
  }
  if (!response.ok) {
    throw new Error(typeof result?.error === 'string' ? result.error : 'The dashboard could not be loaded.');
  }
  return result;
}

export async function submitEducatorConnectionRequest(childEmail) {
  await ensureAal2Session();
  const token = await getSessionAccessToken();
  const response = await fetch('/api/educator/connection-request', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ childEmail }),
  });
  let result;
  try {
    result = await response.json();
  } catch (error) {
    throw new Error('The consent request returned an invalid response.', { cause: error });
  }
  if (!response.ok) {
    throw new Error(typeof result?.error === 'string' ? result.error : 'The consent request could not be sent.');
  }
  return result;
}

export async function withdrawEducatorConnection(connectionRequestId) {
  const token = await getSessionAccessToken();
  const response = await fetch('/api/dashboard/parent', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ connectionRequestId }),
  });
  let result;
  try {
    result = await response.json();
  } catch (error) {
    throw new Error('The consent update returned an invalid response.', { cause: error });
  }
  if (!response.ok) {
    throw new Error(typeof result?.error === 'string' ? result.error : 'Consent could not be withdrawn.');
  }
  return result;
}

export async function replyToFamilyMessage(childId, body) {
  const token = await getSessionAccessToken();
  const response = await fetch('/api/dashboard/parent', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ action: 'reply-family-message', childId, body }),
  });
  let result;
  try {
    result = await response.json();
  } catch (error) {
    throw new Error('The family chat returned an invalid response.', { cause: error });
  }
  if (!response.ok) {
    throw new Error(typeof result?.error === 'string' ? result.error : 'Your message could not be sent.');
  }
  return result;
}

export async function decideEducatorTeachingRequest(requestId, decision) {
  await ensureAal2Session();
  const response = await fetchWithSession('/api/dashboard/educator', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ action: 'decide-teaching-request', requestId, decision }),
  });
  let result;
  try {
    result = await response.json();
  } catch (error) {
    throw new Error('The teaching request returned an invalid response.', { cause: error });
  }
  if (!response.ok) {
    throw new Error(typeof result?.error === 'string' ? result.error : 'The teaching request could not be updated.');
  }
  return result;
}

export async function acceptEducatorTeachingRequest(requestId) {
  return decideEducatorTeachingRequest(requestId, 'accept');
}

export async function rejectEducatorTeachingRequest(requestId) {
  return decideEducatorTeachingRequest(requestId, 'reject');
}

export async function createEducatorZoomMeeting(options = {}) {
  await ensureAal2Session();
  const response = await fetchWithSession('/api/dashboard/educator', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ action: 'create-zoom-meeting', ...options }),
  });
  let result;
  try {
    result = await response.json();
  } catch (error) {
    throw new Error('The Zoom meeting returned an invalid response.', { cause: error });
  }
  if (!response.ok) {
    throw new Error(typeof result?.error === 'string' ? result.error : 'The Zoom meeting could not be created.');
  }
  return result;
}

export async function sendEducatorZoomMeetingEmail(options = {}) {
  await ensureAal2Session();
  const response = await fetchWithSession('/api/dashboard/educator', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ action: 'send-zoom-meeting-email', ...options }),
  });
  let result;
  try {
    result = await response.json();
  } catch (error) {
    throw new Error('The email request returned an invalid response.', { cause: error });
  }
  if (!response.ok) {
    throw new Error(typeof result?.error === 'string' ? result.error : 'The meeting email could not be sent.');
  }
  return result;
}

export async function approveGuardianAccessRequest(guardianRequestId, consent) {
  const token = await getSessionAccessToken();
  const response = await fetch('/api/dashboard/parent', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      action: 'approve-guardian-request',
      guardianRequestId,
      ...consent,
    }),
  });
  let result;
  try {
    result = await response.json();
  } catch (error) {
    throw new Error('The child approval service returned an invalid response.', { cause: error });
  }
  if (!response.ok) {
    throw new Error(typeof result?.error === 'string'
      ? result.error
      : 'The child account request could not be approved.');
  }
  return result;
}

export async function updateUserProfile(profile) {
  const client = requireSupabase();
  const { data, error } = await client.auth.updateUser({ data: profile });
  if (error) throw new Error(error.message, { cause: error });
  if (!data?.user) throw new Error('The account service did not return the updated profile.');
  const current = getCurrentUser() || {};
  const updated = { ...current, ...profile, id: data.user.id, email: data.user.email };
  setLocalItem(LOCAL_STORAGE_KEY_USER, updated);
  return updated;
}

/**
 * Existing accounts created before phone capture can add a number from the
 * account menu. The profile row is the broadcast audience source.
 */
export async function updateAccountPhone(phone) {
  const normalized = normalizePhoneNumber(phone);
  if (!normalized) throw new Error('Enter a valid phone number.');
  const client = requireSupabase();
  const { data: authData, error: authError } = await client.auth.getUser();
  if (authError) throw new Error('Your signed-in account could not be verified.', { cause: authError });
  if (!authData?.user) throw new Error('Sign in before adding a phone number.');
  const { data, error } = await client
    .from('profiles')
    .update({ phone: normalized })
    .eq('id', authData.user.id)
    .select('id,phone')
    .maybeSingle();
  if (error) throw new Error('Your phone number could not be saved.', { cause: error });
  if (!data) throw new Error('Your account profile could not be updated.');
  const current = getCurrentUser() || {};
  const updated = { ...current, phone: data.phone };
  setLocalItem(LOCAL_STORAGE_KEY_USER, updated);
  return updated;
}

function isPrivateProfileImagePath(path, userId, kind) {
  if (typeof path !== 'string' || typeof userId !== 'string' || !userId) return false;
  const folder = kind === 'avatar' ? 'avatar' : kind === 'background' ? 'background' : '';
  return Boolean(folder)
    && new RegExp(`^${userId}/${folder}/[0-9a-f-]{36}[.](webp|jpg)$`, 'i').test(path);
}

async function requireCurrentAuthUser(expectedUserId) {
  const client = requireSupabase();
  const { data, error } = await client.auth.getUser();
  if (error) throw new Error('Your signed-in account could not be verified.', { cause: error });
  if (!data?.user) throw new Error('Sign in to your Idilewa account before updating your profile.');
  if (expectedUserId && data.user.id !== expectedUserId) {
    throw new Error('Your account changed while this profile update was in progress. Please try again.');
  }
  return { client, user: data.user };
}

export async function updateEducatorProfile(profile, { expectedUserId } = {}) {
  const { client, user } = await requireCurrentAuthUser(expectedUserId);
  const payload = {};
  const allowedFields = ['name', 'bio', 'teaching_focus', 'teaching_language', 'profile_avatar_path', 'profile_background_path', 'avatar_url'];
  for (const field of Object.keys(profile || {})) {
    if (!allowedFields.includes(field)) throw new Error('This profile field cannot be changed here.');
  }

  if (Object.hasOwn(profile || {}, 'name')) {
    const name = typeof profile.name === 'string' ? profile.name.trim() : '';
    if (!name || name.length > 60) throw new Error('Enter a name between 1 and 60 characters.');
    payload.name = name;
  }
  if (Object.hasOwn(profile || {}, 'bio')) {
    if (typeof profile.bio !== 'string' || profile.bio.length > 500) {
      throw new Error('Your teaching introduction must be 500 characters or fewer.');
    }
    payload.bio = profile.bio.trim();
  }
  if (Object.hasOwn(profile || {}, 'teaching_focus')) {
    if (typeof profile.teaching_focus !== 'string' || profile.teaching_focus.length > 240) {
      throw new Error('Your teaching focus must be 240 characters or fewer.');
    }
    payload.teaching_focus = profile.teaching_focus.trim();
  }
  if (Object.hasOwn(profile || {}, 'teaching_language')) {
    if (typeof profile.teaching_language !== 'string' || !/^[a-z][a-z-]{1,39}$/.test(profile.teaching_language)) {
      throw new Error('Choose a valid primary teaching language.');
    }
    payload.teaching_language = profile.teaching_language;
  }
  if (Object.hasOwn(profile || {}, 'avatar_url')) {
    const avatarUrl = profile.avatar_url;
    if (avatarUrl !== null && !isTutorAvatarPreset(avatarUrl)) {
      throw new Error('Choose one of the illustrated avatars, or upload your own photo.');
    }
    payload.avatar_url = avatarUrl;
    if (avatarUrl) payload.profile_avatar_path = null;
  }
  for (const [field, kind] of [
    ['profile_avatar_path', 'avatar'],
    ['profile_background_path', 'background'],
  ]) {
    if (!Object.hasOwn(profile || {}, field)) continue;
    if (profile[field] !== null && !isPrivateProfileImagePath(profile[field], user.id, kind)) {
      throw new Error('The selected profile image is not stored in your private account folder.');
    }
    payload[field] = profile[field];
  }
  if (!Object.keys(payload).length) throw new Error('There are no profile changes to save.');

  const { data, error } = await client
    .from('profiles')
    .update(payload)
    .eq('id', user.id)
    .eq('role', 'educator')
    .select('id, name, role, avatar_url, profile_avatar_path, profile_background_path, bio, teaching_focus, teaching_language, points, streak')
    .maybeSingle();
  if (error) throw new Error('Your educator profile could not be saved.', { cause: error });
  if (!data) throw new Error('Only the signed-in educator can update this profile.');

  const updated = mapAuthUser(user, { ...user.user_metadata, ...data });
  setLocalItem(LOCAL_STORAGE_KEY_USER, updated);
  return updated;
}

export async function getTutorProfileMedia(expectedUserId) {
  const { client, user } = await requireCurrentAuthUser(expectedUserId);
  const { data: profile, error } = await client
    .from('profiles')
    .select('id, role, profile_avatar_path, profile_background_path, avatar_url')
    .eq('id', user.id)
    .eq('role', 'educator')
    .maybeSingle();
  if (error) throw new Error('Your private profile images could not be loaded.', { cause: error });
  if (!profile) throw new Error('Only the signed-in educator can access these profile images.');

  const storage = client.storage.from(TUTOR_PROFILE_MEDIA_BUCKET);
  const signedUrl = async (path, kind) => {
    if (!path) return '';
    if (!isPrivateProfileImagePath(path, user.id, kind)) {
      throw new Error('A saved profile image is outside your private account folder.');
    }
    const { data, error: signedUrlError } = await storage.createSignedUrl(path, 60 * 60);
    if (signedUrlError) throw new Error('A private profile image could not be opened.', { cause: signedUrlError });
    if (!data?.signedUrl) throw new Error('The private image service returned no profile image URL.');
    return data.signedUrl;
  };
  const [signedAvatarUrl, backgroundUrl] = await Promise.all([
    signedUrl(profile.profile_avatar_path, 'avatar'),
    signedUrl(profile.profile_background_path, 'background'),
  ]);
  const presetAvatarUrl = isTutorAvatarPreset(profile.avatar_url) ? profile.avatar_url : '';
  return {
    avatarPath: profile.profile_avatar_path || '',
    backgroundPath: profile.profile_background_path || '',
    avatarUrl: signedAvatarUrl || presetAvatarUrl,
    backgroundUrl,
  };
}

export async function uploadTutorProfileImage(image, kind, { expectedUserId } = {}) {
  if (!['avatar', 'background'].includes(kind)) throw new Error('Choose a profile picture or cover picture.');
  if (!(image instanceof Blob) || !['image/webp', 'image/jpeg'].includes(image.type) || image.size < 1 || image.size > TUTOR_PROFILE_IMAGE_MAX_BYTES) {
    throw new Error('The prepared image must be a WebP or JPEG file no larger than 2 MB.');
  }
  const { client, user } = await requireCurrentAuthUser(expectedUserId);
  const { data: profile, error: profileError } = await client
    .from('profiles')
    .select('id, role, profile_avatar_path, profile_background_path')
    .eq('id', user.id)
    .eq('role', 'educator')
    .maybeSingle();
  if (profileError) throw new Error('Your educator profile could not be verified for image upload.', { cause: profileError });
  if (!profile) throw new Error('Only the signed-in educator can upload profile images.');

  const imageId = globalThis.crypto?.randomUUID?.();
  if (!imageId) throw new Error('Secure image naming is unavailable in this browser. Try a current browser.');
  const extension = image.type === 'image/webp' ? 'webp' : 'jpg';
  const path = `${user.id}/${kind}/${imageId}.${extension}`;
  const previousPath = kind === 'avatar' ? profile.profile_avatar_path : profile.profile_background_path;
  const storage = client.storage.from(TUTOR_PROFILE_MEDIA_BUCKET);
  const { error: uploadError } = await storage.upload(path, image, {
    cacheControl: '3600',
    contentType: image.type,
    upsert: false,
  });
  if (uploadError) throw new Error('Your profile image could not be uploaded.', { cause: uploadError });

  const profileField = kind === 'avatar' ? 'profile_avatar_path' : 'profile_background_path';
  try {
    await updateEducatorProfile({ [profileField]: path }, { expectedUserId: user.id });
  } catch (error) {
    const { error: cleanupError } = await storage.remove([path]);
    if (cleanupError) {
      throw new Error(`${error instanceof Error ? error.message : 'Your profile image could not be saved.'} The unused upload could not be removed.`, { cause: error });
    }
    throw error;
  }

  let cleanupWarning = '';
  if (previousPath && previousPath !== path && isPrivateProfileImagePath(previousPath, user.id, kind)) {
    const { error: removeError } = await storage.remove([previousPath]);
    if (removeError) cleanupWarning = 'Your new image is saved, but the previous image could not be removed automatically.';
  }
  return { path, cleanupWarning };
}

export async function getParentProfileAvatar(expectedUserId) {
  const { client, user } = await requireCurrentAuthUser(expectedUserId);
  const { data: profile, error } = await client
    .from('profiles')
    .select('id, role, profile_avatar_path')
    .eq('id', user.id)
    .eq('role', 'parent')
    .maybeSingle();
  if (error) throw new Error('Your parent profile picture could not be loaded.', { cause: error });
  if (!profile) throw new Error('Only the signed-in parent can access this profile picture.');
  const avatarPath = profile.profile_avatar_path || '';
  if (!avatarPath) return { avatarPath: '', avatarUrl: '' };
  if (!isPrivateProfileImagePath(avatarPath, user.id, 'avatar')) {
    throw new Error('The saved profile picture is outside your private account folder.');
  }
  const { data, error: signedUrlError } = await client.storage
    .from(TUTOR_PROFILE_MEDIA_BUCKET)
    .createSignedUrl(avatarPath, 60 * 60);
  if (signedUrlError) throw new Error('Your private profile picture could not be opened.', { cause: signedUrlError });
  if (!data?.signedUrl) throw new Error('The private image service returned no profile picture URL.');
  return { avatarPath, avatarUrl: data.signedUrl };
}

export async function uploadParentProfileAvatar(image, { expectedUserId } = {}) {
  if (!(image instanceof Blob) || !['image/webp', 'image/jpeg'].includes(image.type) || image.size < 1 || image.size > TUTOR_PROFILE_IMAGE_MAX_BYTES) {
    throw new Error('The prepared image must be a WebP or JPEG file no larger than 2 MB.');
  }
  const { client, user } = await requireCurrentAuthUser(expectedUserId);
  const { data: profile, error: profileError } = await client
    .from('profiles')
    .select('id, role, profile_avatar_path')
    .eq('id', user.id)
    .eq('role', 'parent')
    .maybeSingle();
  if (profileError) throw new Error('Your parent profile could not be verified for image upload.', { cause: profileError });
  if (!profile) throw new Error('Only the signed-in parent can upload a profile picture.');

  const imageId = globalThis.crypto?.randomUUID?.();
  if (!imageId) throw new Error('Secure image naming is unavailable in this browser. Try a current browser.');
  const extension = image.type === 'image/webp' ? 'webp' : 'jpg';
  const path = `${user.id}/avatar/${imageId}.${extension}`;
  const previousPath = profile.profile_avatar_path || '';
  const storage = client.storage.from(TUTOR_PROFILE_MEDIA_BUCKET);
  const { error: uploadError } = await storage.upload(path, image, {
    cacheControl: '3600',
    contentType: image.type,
    upsert: false,
  });
  if (uploadError) throw new Error('Your profile picture could not be uploaded.', { cause: uploadError });

  try {
    const { data, error } = await client
      .from('profiles')
      .update({ profile_avatar_path: path })
      .eq('id', user.id)
      .eq('role', 'parent')
      .select('id, profile_avatar_path')
      .maybeSingle();
    if (error) throw new Error('Your parent profile picture could not be saved.', { cause: error });
    if (!data) throw new Error('Only the signed-in parent can update this profile picture.');
  } catch (error) {
    const { error: cleanupError } = await storage.remove([path]);
    if (cleanupError) {
      throw new Error(`${error instanceof Error ? error.message : 'Your profile picture could not be saved.'} The unused upload could not be removed.`, { cause: error });
    }
    throw error;
  }

  const current = getCurrentUser() || {};
  setLocalItem(LOCAL_STORAGE_KEY_USER, { ...current, profileAvatarPath: path });
  let cleanupWarning = '';
  if (previousPath && previousPath !== path && isPrivateProfileImagePath(previousPath, user.id, 'avatar')) {
    const { error: removeError } = await storage.remove([previousPath]);
    if (removeError) cleanupWarning = 'Your new picture is saved, but the previous picture could not be removed automatically.';
  }
  return { path, cleanupWarning };
}

export async function saveProgress({ userId, lessonType, lessonId, meta = {} }) {
  const completedAt = new Date().toISOString();
  if (isAuthenticatedUserId(userId)) {
    const client = requireSupabase();
    const { data, error } = await client
      .from('progress')
      .upsert({
        user_id: userId,
        lesson_type: lessonType,
        lesson_id: lessonId,
        completed_at: completedAt,
        meta,
      }, { onConflict: 'user_id,lesson_type,lesson_id' })
      .select('id,user_id,lesson_type,lesson_id,meta,completed_at')
      .single();
    const record = mapProgress(requirePersistedResult(data, error, 'Lesson progress could not be saved to your account.'));
    void sendActivityEvent('learning.lesson_completed', {
      lessonType,
      lessonId,
      language: meta.language || '',
      level: meta.level || '',
      dedupeKey: `lesson:${userId}:${lessonType}:${lessonId}`,
    });
    return record;
  }
  const entry = {
    id: `prog_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    userId: userId || 'anonymous',
    lessonType,
    lessonId,
    meta,
    completedAt,
  };
  const progressList = getLocalItem(LOCAL_STORAGE_KEY_PROGRESS, []);
  progressList.push(entry);
  setLocalItem(LOCAL_STORAGE_KEY_PROGRESS, progressList);
  return entry;
}

export async function getUserProgress(userId) {
  if (isAuthenticatedUserId(userId)) {
    const client = requireSupabase();
    const { data, error } = await client
      .from('progress')
      .select('id,user_id,lesson_type,lesson_id,meta,completed_at')
      .eq('user_id', userId)
      .order('completed_at', { ascending: false });
    if (error) throw new Error('Lesson progress could not be loaded from your account.', { cause: error });
    return (data || []).map(mapProgress);
  }
  const all = getLocalItem(LOCAL_STORAGE_KEY_PROGRESS, []);
  return userId ? all.filter((entry) => entry.userId === userId || entry.userId === 'anonymous') : all;
}

export async function saveCodeSubmission({ userId, title, code, output = '', language = 'yorubascript' }) {
  if (isAuthenticatedUserId(userId)) {
    const client = requireSupabase();
    const { data, error } = await client
      .from('code_submissions')
      .insert({
        user_id: userId,
        title: title || 'Koodu Yorùbá Titun',
        code,
        output,
        language,
      })
      .select('id,user_id,title,code,output,language,created_at')
      .single();
    return mapCodeSubmission(requirePersistedResult(data, error, 'Your code could not be saved to your account.'));
  }
  const submission = {
    id: `code_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    userId: userId || 'anonymous',
    title: title || 'Koodu Yorùbá Titun',
    code,
    output,
    language,
    createdAt: new Date().toISOString(),
  };
  const codeList = getLocalItem(LOCAL_STORAGE_KEY_CODE, []);
  codeList.unshift(submission);
  setLocalItem(LOCAL_STORAGE_KEY_CODE, codeList);
  return submission;
}

export async function getUserCodeSubmissions(userId) {
  if (isAuthenticatedUserId(userId)) {
    const client = requireSupabase();
    const { data, error } = await client
      .from('code_submissions')
      .select('id,user_id,title,code,output,language,created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });
    if (error) throw new Error('Your saved code could not be loaded from your account.', { cause: error });
    return (data || []).map(mapCodeSubmission);
  }
  const all = getLocalItem(LOCAL_STORAGE_KEY_CODE, []);
  return userId ? all.filter((entry) => entry.userId === userId || entry.userId === 'anonymous') : all;
}

export async function saveVoiceRecord({ userId, text, targetLang, audioScore, pitchHz, lessonId = '' }) {
  if (isAuthenticatedUserId(userId)) {
    const client = requireSupabase();
    const { data, error } = await client
      .from('voice_submissions')
      .insert({
        user_id: userId,
        text,
        target_lang: targetLang,
        audio_score: audioScore,
        pitch_hz: pitchHz,
        lesson_id: lessonId,
      })
      .select('id,user_id,text,target_lang,audio_score,pitch_hz,lesson_id,created_at')
      .single();
    const record = mapVoiceRecord(requirePersistedResult(data, error, 'Your voice practice could not be saved to your account.'));
    void sendActivityEvent('learning.voice_attempted', {
      lessonId: lessonId || '',
      language: targetLang || '',
      score: Number.isFinite(Number(audioScore)) ? Number(audioScore) : null,
    });
    return record;
  }
  const record = {
    id: `voice_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    userId: userId || 'anonymous',
    text,
    targetLang,
    audioScore,
    pitchHz,
    lessonId,
    createdAt: new Date().toISOString(),
  };
  const voiceList = getLocalItem(LOCAL_STORAGE_KEY_VOICE, []);
  voiceList.unshift(record);
  setLocalItem(LOCAL_STORAGE_KEY_VOICE, voiceList);
  return record;
}

export async function getUserVoiceRecords(userId) {
  if (isAuthenticatedUserId(userId)) {
    const client = requireSupabase();
    const { data, error } = await client
      .from('voice_submissions')
      .select('id,user_id,text,target_lang,audio_score,pitch_hz,lesson_id,created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });
    if (error) throw new Error('Your voice practice records could not be loaded from your account.', { cause: error });
    return (data || []).map(mapVoiceRecord);
  }
  const all = getLocalItem(LOCAL_STORAGE_KEY_VOICE, []);
  return userId ? all.filter((entry) => entry.userId === userId || entry.userId === 'anonymous') : all;
}

export async function getAdultLearningSummary(userId) {
  if (!isAuthenticatedUserId(userId)) {
    throw new Error('Sign in to load your learning summary.');
  }
  const client = requireSupabase();
  const [
    { count: lessonCount, error: lessonError },
    { count: codingCount, error: codingError },
    { count: voiceCount, error: voiceError },
    { data: recentActivity, error: activityError },
  ] = await Promise.all([
    client.from('progress')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .eq('lesson_type', 'lesson'),
    client.from('code_submissions')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId),
    client.from('voice_submissions')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId),
    client.from('progress')
      .select('lesson_type,lesson_id,completed_at')
      .eq('user_id', userId)
      .eq('lesson_type', 'lesson')
      .order('completed_at', { ascending: false })
      .limit(5),
  ]);
  if (lessonError || codingError || voiceError || activityError) {
    throw new Error('Your learning summary could not be loaded.', {
      cause: lessonError || codingError || voiceError || activityError,
    });
  }
  if (![lessonCount, codingCount, voiceCount].every(Number.isInteger)) {
    throw new Error('Your learning summary returned incomplete totals.');
  }
  return {
    completedLessons: lessonCount,
    codingSessions: codingCount,
    voicePractices: voiceCount,
    recentActivity: recentActivity || [],
  };
}

/**
 * Multi-factor authentication (Supabase TOTP).
 *
 * The Idilewa Supabase project has TOTP enrolment and verification switched
 * on. These helpers let the sign-in dialog ask for a 6-digit code, and let a
 * new or existing account add an authenticator app.
 */
export async function getMfaFactorState() {
  const client = requireSupabase();
  const { data, error } = await client.auth.mfa.listFactors();
  if (error) throw new Error('Your two-step verification settings could not be loaded.', { cause: error });
  const factors = Array.isArray(data?.all) ? data.all : [...(data?.totp || [])];
  const verified = factors.find((factor) => factor.status === 'verified');
  return { verifiedFactorId: verified?.id || '', factors };
}

export async function startTotpEnrollment(friendlyName = 'Idilewa authenticator') {
  const client = requireSupabase();
  const current = await getMfaFactorState();
  for (const factor of current.factors.filter((item) => item.status !== 'verified')) {
    await client.auth.mfa.unenroll({ factorId: factor.id });
  }
  const { data, error } = await client.auth.mfa.enroll({ factorType: 'totp', friendlyName });
  if (error) throw new Error('Two-step verification could not start. Try again.', { cause: error });
  return {
    factorId: data.id,
    qrCode: data.totp?.qr_code || '',
    secret: data.totp?.secret || '',
  };
}

export async function verifyTotpCode(factorId, code) {
  const client = requireSupabase();
  if (!factorId) throw new Error('Two-step verification is not set up for this account.');
  if (!/^[0-9]{6}$/.test(String(code || '').trim())) {
    throw new Error('Enter the 6-digit code from your authenticator app.');
  }
  const challenge = await client.auth.mfa.challenge({ factorId });
  if (challenge.error) {
    throw new Error('The security code could not be checked. Try again.', { cause: challenge.error });
  }
  const { data, error } = await client.auth.mfa.verify({
    factorId,
    challengeId: challenge.data.id,
    code: String(code).trim(),
  });
  if (error) {
    throw new Error('That code did not work. Enter the newest code from your authenticator app.', { cause: error });
  }
  if (data?.session?.access_token && data.session.refresh_token) {
    await client.auth.setSession({
      access_token: data.session.access_token,
      refresh_token: data.session.refresh_token,
    });
  }
  return data;
}
