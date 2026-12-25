#!/usr/bin/env node
/**
 * Ask the live site which voice a Yorùbá phrase actually reaches.
 *
 * Usage:
 *   node scripts/voice-check.mjs                  # checks https://idilewa.com
 *   node scripts/voice-check.mjs http://localhost:3000
 *
 * Exit code 0 means the studio voice answered every route.
 */
const base = (process.argv[2] || 'https://idilewa.com').replace(/\/$/, '');
const origin = new URL(base).origin;
const SAMPLE = 'Ẹ káàárọ̀, ṣé àlàáfíà ni?';

function row(name, ok, detail) {
  return { name, ok, detail };
}

async function call(path, init = {}) {
  const response = await fetch(`${base}${path}`, {
    ...init,
    headers: { Accept: 'application/json', Origin: origin, ...(init.headers || {}) },
    signal: AbortSignal.timeout(60_000),
  });
  return response;
}

async function json(path, init) {
  const response = await call(path, init);
  const body = await response.json().catch(() => null);
  return { response, body };
}

const rows = [];

const status = await json('/api/plotweaver/status');
rows.push(row('status', status.body?.studioVoice === true, `studio key: ${status.response.status === 200 ? status.body?.studioVoice : status.response.status}`));

const diagnostics = await json('/api/plotweaver/diagnostics?probe=1');
const verdict = diagnostics.body?.verdict;
// A deployment without the verdict still has to say something true, so read
// the probe it already ran.
const speechProbe = diagnostics.body?.probes?.speech;
const verdictDetail = verdict
  ? `${verdict.code} — ${verdict.message}`
  : speechProbe
    ? `probe: speech ${speechProbe.status}${speechProbe.ok ? '' : ` — ${String(speechProbe.detail || '').slice(0, 120)}`}`
    : `HTTP ${diagnostics.response.status}`;
rows.push(row('diagnostics', verdict?.code === 'ok' || speechProbe?.ok === true, verdictDetail));

const voices = await json('/api/plotweaver/voices?language=yo');
const voiceList = Array.isArray(voices.body) ? voices.body : [];
const native = voiceList.filter((voice) => voice?.is_native !== false);
rows.push(row('voices (yo)', native.length > 0, native.length ? native.map((voice) => voice.voice_id).slice(0, 4).join(', ') : `HTTP ${voices.response.status}`));

let speechProvider = '';
let speechBytes = 0;
try {
  const response = await call('/api/plotweaver/speech', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'audio/wav' },
    body: JSON.stringify({ text: SAMPLE, language: 'yo' }),
  });
  speechProvider = response.headers.get('x-voice-provider') || '';
  const audio = Buffer.from(await response.arrayBuffer());
  speechBytes = audio.length;
  const audioHeader = response.headers.get('content-type') || '';
  rows.push(row(
    'speech (yo)',
    response.ok && speechProvider === 'plotweaver',
    response.ok ? `${speechProvider || 'unknown provider'}, ${speechBytes} bytes of ${audioHeader}` : `HTTP ${response.status}`,
  ));
} catch (error) {
  rows.push(row('speech (yo)', false, error instanceof Error ? error.message : 'request failed'));
}

const translate = await json('/api/translate', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ text: 'Good morning', source: 'en', target: 'yo' }),
});
const translated = translate.body?.translated || translate.body?.translated_text || '';
rows.push(row(
  'translate (en→yo)',
  translate.response.ok && Boolean(translated),
  translated ? `by ${translate.body?.provider || 'unknown'} — ${translated}` : `HTTP ${translate.response.status}`,
));

const width = Math.max(...rows.map((entry) => entry.name.length));
for (const entry of rows) {
  console.log(`${entry.ok ? 'OK  ' : 'DOWN'}  ${entry.name.padEnd(width)}  ${entry.detail}`);
}

const studioOk = rows.filter((entry) => entry.name === 'speech (yo)').every((entry) => entry.ok);
console.log(studioOk
  ? '\nThe studio voice answered. Native Yorùbá is live.'
  : '\nThe studio voice did not answer, so learners hear the backup voice. See the diagnostics line above for whose job the fix is.');
process.exit(studioOk ? 0 : 1);
