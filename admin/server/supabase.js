function config() {
  return {
    url: (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || '').replace(/\/+$/, ''),
    anonKey: process.env.SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '',
    serviceKey: process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || '',
  };
}

function requireConfig() {
  const value = config();
  if (!value.url || !value.serviceKey) {
    throw Object.assign(new Error('The admin database is not configured.'), { statusCode: 503 });
  }
  return value;
}

async function parseResponse(response) {
  let payload = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }
  if (!response.ok) {
    const message = payload?.message || payload?.error_description || payload?.error || 'Supabase request failed.';
    throw Object.assign(new Error(message), { statusCode: response.status >= 500 ? 503 : 400 });
  }
  return payload;
}

export async function serviceRequest(path, { method = 'GET', body, headers = {} } = {}) {
  const { url, serviceKey } = requireConfig();
  const response = await fetch(`${url}/rest/v1/${path}`, {
    method,
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      Accept: 'application/json',
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return parseResponse(response);
}

export async function selectRows(table, query = '') {
  const suffix = query ? `?${query}` : '';
  return serviceRequest(`${table}${suffix}`);
}

export async function insertRow(table, row) {
  return serviceRequest(table, {
    method: 'POST',
    body: row,
    headers: { Prefer: 'return=representation' },
  });
}

export async function updateRows(table, query, patch) {
  return serviceRequest(`${table}?${query}`, {
    method: 'PATCH',
    body: patch,
    headers: { Prefer: 'return=representation' },
  });
}

export async function countRows(table, query = '', selectColumn = 'id') {
  const { url, serviceKey } = requireConfig();
  const suffix = query ? `&${query}` : '';
  const response = await fetch(`${url}/rest/v1/${table}?select=${encodeURIComponent(selectColumn)}${suffix}`, {
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      Prefer: 'count=exact',
      Range: '0-0',
    },
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    throw Object.assign(new Error(payload?.message || 'Count request failed.'), {
      statusCode: response.status >= 500 ? 503 : 400,
    });
  }
  const range = response.headers.get('content-range') || '';
  const total = Number(range.split('/').at(-1));
  return Number.isFinite(total) ? total : 0;
}

export async function signInWithPassword(email, password) {
  const value = config();
  if (!value.url || !value.anonKey) {
    throw Object.assign(new Error('Admin authentication is not configured.'), { statusCode: 503 });
  }
  const response = await fetch(`${value.url}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: {
      apikey: value.anonKey,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ email, password }),
  });
  const payload = await parseResponse(response);
  if (!payload?.user?.id || !payload?.access_token) {
    throw Object.assign(new Error('Admin sign-in failed.'), { statusCode: 401 });
  }
  return payload;
}

export function isConfigured() {
  const value = config();
  return Boolean(value.url && value.anonKey && value.serviceKey);
}
