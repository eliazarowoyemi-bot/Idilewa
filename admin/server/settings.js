import { selectRows } from './supabase.js';
import {
  ADMIN_SESSION_COOKIE,
  ADMIN_SESSION_TTL_SECONDS,
  LOGIN_MAX_FAILURES,
  LOGIN_WINDOW_MINUTES,
  SENSITIVE_ROLES,
} from './constants.js';
import { adminAccount } from './security.js';
import { systemConfig } from './system.js';

export const ROLE_MATRIX = Object.freeze([
  {
    role: 'super_admin',
    label: 'Super Admin',
    access: ['Every surface', 'Admin allowlist', 'Payments', 'Settings', 'Audit trail'],
  },
  {
    role: 'operations',
    label: 'Operations',
    access: ['People, learning, tutoring, families and AI surfaces', 'Learner email', 'System health'],
  },
  {
    role: 'finance',
    label: 'Finance',
    access: ['Payments', 'Payment history in People', 'No admin allowlist or settings'],
  },
  {
    role: 'safeguarding',
    label: 'Safeguarding',
    access: ['People and families', 'Learner email', 'No payments or settings'],
  },
  {
    role: 'auditor',
    label: 'Auditor',
    access: ['Read-only audit, security and system health', 'No learner email or payments'],
  },
]);

export function roleMatrix() {
  return ROLE_MATRIX.map((entry) => ({ ...entry, access: [...entry.access] }));
}

export async function getSettingsOverview() {
  const rows = await selectRows(
    'admin_users',
    'select=user_id,email,display_name,role,status,mfa_required,last_seen_at,created_at&order=created_at.asc',
  );
  const admins = (rows || []).map(adminAccount);
  return {
    generatedAt: new Date().toISOString(),
    roles: roleMatrix(),
    admins,
    stats: {
      activeAdmins: admins.filter((admin) => admin.status === 'active').length,
      suspendedAdmins: admins.filter((admin) => admin.status === 'suspended').length,
      mfaRequired: admins.filter((admin) => admin.mfaRequired).length,
    },
    policy: {
      sessionCookie: ADMIN_SESSION_COOKIE,
      cookieFlags: 'HttpOnly, SameSite=Lax, Secure in production',
      sessionTtlHours: Math.round(ADMIN_SESSION_TTL_SECONDS / 3600),
      loginWindowMinutes: LOGIN_WINDOW_MINUTES,
      loginMaxFailures: LOGIN_MAX_FAILURES,
      sensitiveRoles: SENSITIVE_ROLES,
      mfaEnforcement: 'MFA is flagged per admin; TOTP enrolment is a separate security change.',
    },
    environment: systemConfig(),
  };
}
