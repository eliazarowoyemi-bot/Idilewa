/**
 * The one place a server route reads the Supabase service credentials.
 *
 * Deployments carry either the legacy pair (SUPABASE_URL +
 * SUPABASE_SERVICE_ROLE_KEY) or the names the Supabase/Vercel integration
 * injects (NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SECRET_KEY). A route that knows
 * only one pair silently reports itself unconfigured, so this lives apart from
 * the mail transport and every caller reads the same names.
 */
// Every server route must read the same variable names. Deployments carry either
// the legacy pair (SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY) or the names the
// Supabase/Vercel integration injects (NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SECRET_KEY),
// and a route that knows only one pair silently reports itself unconfigured.
export function readSupabaseAdminConfig() {
  const url = process.env.SUPABASE_URL
    || process.env.SUPABASE_PUBLIC_URL
    || process.env.NEXT_PUBLIC_SUPABASE_URL
    || process.env.VITE_SUPABASE_PROJECT_URL
    || process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY
    || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return { url: url.replace(/\/+$/, ''), key };
}
