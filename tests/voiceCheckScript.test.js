import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createServer } from 'node:http';
import test from 'node:test';

const SCRIPT = new URL('../scripts/voice-check.mjs', import.meta.url).pathname;

/**
 * The check script is what the owner runs after renewing, so it has to read the
 * live answers correctly: exit 0 only when the studio voice actually spoke.
 */
async function runAgainst({ speechProvider = 'plotweaver', speechStatus = 200, verdict }) {
  const server = createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    if (url.pathname === '/api/plotweaver/status') {
      res.setHeader('content-type', 'application/json');
      return res.end(JSON.stringify({ studioVoice: true }));
    }
    if (url.pathname === '/api/plotweaver/diagnostics') {
      res.setHeader('content-type', 'application/json');
      return res.end(JSON.stringify({
        ...(verdict ? { verdict } : {}),
        probes: { speech: { status: speechStatus, ok: speechStatus === 200, detail: 'access_expired' } },
      }));
    }
    if (url.pathname === '/api/plotweaver/voices') {
      res.setHeader('content-type', 'application/json');
      return res.end(JSON.stringify([{ voice_id: 'aderonke', is_native: true }]));
    }
    if (url.pathname === '/api/plotweaver/speech') {
      res.setHeader('content-type', 'audio/wav');
      if (speechProvider) res.setHeader('x-voice-provider', speechProvider);
      return res.end(Buffer.from([1, 2, 3, 4]));
    }
    if (url.pathname === '/api/translate') {
      res.setHeader('content-type', 'application/json');
      return res.end(JSON.stringify({ translated: 'Ẹ kú àárọ̀', provider: 'Gemini' }));
    }
    res.statusCode = 404;
    return res.end('{}');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    return await new Promise((resolve) => {
      execFile(process.execPath, [SCRIPT, `http://127.0.0.1:${port}`], (error, stdout) => {
        resolve({ code: error ? error.code : 0, output: stdout });
      });
    });
  } finally {
    server.close();
  }
}

test('the script passes only when the studio voice spoke', async () => {
  const renewed = await runAgainst({ speechProvider: 'plotweaver', verdict: { code: 'ok', message: 'fine' } });
  assert.equal(renewed.code, 0);
  assert.match(renewed.output, /OK\s+speech \(yo\)\s+plotweaver, 4 bytes of audio\/wav/);
  assert.match(renewed.output, /Native Yorùbá is live/);
});

test('the script fails while lessons run on the backup voice', async () => {
  const expired = await runAgainst({ speechProvider: 'idilewa', speechStatus: 403 });
  assert.equal(expired.code, 1);
  assert.match(expired.output, /DOWN\s+speech \(yo\)\s+idilewa/);
  assert.match(expired.output, /probe: speech 403/);
  assert.match(expired.output, /learners hear the backup voice/);
});

test('the script reads a provider header that is missing without guessing', async () => {
  const silent = await runAgainst({ speechProvider: '' });
  assert.equal(silent.code, 1);
  assert.match(silent.output, /unknown provider/);
});
