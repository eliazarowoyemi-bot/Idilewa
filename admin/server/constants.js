export const ADMIN_ROLES = Object.freeze([
  'super_admin',
  'operations',
  'finance',
  'safeguarding',
  'auditor',
]);

export const ADMIN_ROLE_RANK = Object.freeze({
  auditor: 1,
  safeguarding: 2,
  finance: 2,
  operations: 3,
  super_admin: 4,
});

export const ADMIN_SESSION_COOKIE = 'idilewa_admin_session';
export const ADMIN_SESSION_TTL_SECONDS = 8 * 60 * 60;
export const LOGIN_WINDOW_MINUTES = 15;
export const LOGIN_MAX_FAILURES = 5;

export const EVENT_TYPES = Object.freeze([
  'auth.signup',
  'auth.signin',
  'auth.signout',
  'auth.signin_failed',
  'auth.password_reset',
  'auth.mfa_passed',
  'auth.mfa_failed',
  'child.dashboard_view',
  'adult.dashboard_view',
  'parent.dashboard_view',
  'tutor.dashboard_view',
  'learning.lesson_started',
  'learning.lesson_completed',
  'learning.voice_attempted',
  'learning.voice_passed',
  'learning.voice_failed',
  'learning.ai_conversation',
  'tutoring.connection_requested',
  'tutoring.connection_approved',
  'tutoring.lesson_created',
  'tutoring.lesson_started',
  'tutoring.lesson_ended',
  'tutoring.feedback_submitted',
  'tutoring.recording_started',
  'tutoring.recording_completed',
  'payment.checkout_started',
  'payment.checkout_failed',
  'payment.succeeded',
  'payment.failed',
  'payment.refunded',
  'subscription.changed',
  'subscription.canceled',
  'family.task_created',
  'family.task_completed',
  'family.reward_requested',
  'admin.login',
  'admin.login_failed',
  'admin.logout',
  'admin.view',
  'admin.export',
  'admin.action',
]);

export const SENSITIVE_ROLES = Object.freeze(['super_admin', 'operations', 'safeguarding']);
