/**
 * Supabase connection settings for serverless functions.
 *
 * A Vercel project can expose the same project under several names. This
 * deployment sets NEXT_PUBLIC_SUPABASE_URL / VITE_SUPABASE_PROJECT_URL and
 * SUPABASE_SECRET_KEY, so accept every documented alias instead of assuming
 * SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY exist.
 */
const URL_VARIABLES = Object.freeze([
  'SUPABASE_URL',
  'SUPABASE_PUBLIC_URL',
  'NEXT_PUBLIC_SUPABASE_URL',
  'VITE_SUPABASE_PROJECT_URL',
]);

const SERVER_KEY_VARIABLES = Object.freeze([
  'SUPABASE_SERVICE_ROLE_KEY',
  'SUPABASE_SECRET_KEY',
]);

export function firstConfigured(variables, env = process.env) {
  for (const name of variables) {
    const value = env[name]?.trim();
    if (value) return value;
  }
  return '';
}

export function getSupabaseUrl(env = process.env) {
  const configured = firstConfigured(URL_VARIABLES, env);
  if (configured) return configured;
  const projectRef = env.SUPABASE_PROJECT_REF?.trim();
  return projectRef ? `https://${projectRef}.supabase.co` : '';
}

export function getSupabaseServiceKey(env = process.env) {
  return firstConfigured(SERVER_KEY_VARIABLES, env);
}

export function resolveSupabaseSettings(env = process.env) {
  return { url: getSupabaseUrl(env), key: getSupabaseServiceKey(env) };
}
