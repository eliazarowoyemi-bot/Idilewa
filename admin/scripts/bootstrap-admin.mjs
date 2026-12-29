#!/usr/bin/env node
/**
 * Creates the first Super Admin in the Idilewa Admin Console.
 * Run once with server-side environment variables. Never commit the password.
 *
 *   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... \
 *   ADMIN_EMAIL=admin@idilewa.com ADMIN_PASSWORD='...' \
 *   node scripts/bootstrap-admin.mjs
 */
const url = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || '';
const email = String(process.env.ADMIN_EMAIL || '').trim().toLowerCase();
const password = String(process.env.ADMIN_PASSWORD || '');
const displayName = String(process.env.ADMIN_NAME || 'Idilewa Admin').trim();

if (!url || !serviceKey) {
  console.error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.');
  process.exit(1);
}
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 12) {
  console.error('Set a valid ADMIN_EMAIL and an ADMIN_PASSWORD of at least 12 characters.');
  process.exit(1);
}

const headers = {
  apikey: serviceKey,
  Authorization: `Bearer ${serviceKey}`,
  'Content-Type': 'application/json',
};

async function json(response) {
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.message || payload.error_description || `HTTP ${response.status}`);
  return payload;
}

async function findUser() {
  const response = await fetch(`${url}/auth/v1/admin/users?page=1&per_page=1000`, { headers });
  const payload = await json(response);
  return (payload.users || []).find((user) => String(user.email || '').toLowerCase() === email) || null;
}

async function createOrFindUser() {
  const response = await fetch(`${url}/auth/v1/admin/users`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      email,
      password,
      email_confirm: true,
      user_metadata: { name: displayName, role: 'adult' },
    }),
  });
  if (response.ok) return json(response);
  const existing = await findUser();
  if (existing) return existing;
  const payload = await response.json().catch(() => ({}));
  throw new Error(payload.message || 'The admin auth user could not be created.');
}

const user = await createOrFindUser();
const insert = await fetch(`${url}/rest/v1/admin_users?on_conflict=user_id`, {
  method: 'POST',
  headers: {
    ...headers,
    Prefer: 'resolution=merge-duplicates,return=representation',
  },
  body: JSON.stringify({
    user_id: user.id,
    email,
    display_name: displayName,
    role: 'super_admin',
    status: 'active',
    mfa_required: false,
  }),
});
const admin = await json(insert);
console.log(`Super Admin ready: ${admin[0]?.email || email} (${admin[0]?.role || 'super_admin'})`);
console.log('Open https://admin.idilewa.com and sign in. Enable TOTP during the hardening phase.');
