import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const result = await build({ entryPoints: ['src/lib/marketing.ts'], bundle: true, write: false, format: 'esm', platform: 'node' });
const { fetchMarketingSummary } = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);
const valid = { ok: true, visitors: 1234, sessions: 88, views: 456, period: { start: '6daysAgo', end: 'today', timeZone: 'America/Sao_Paulo' }, subjectToThresholding: false };
test('usa sessão para consultar a função e mantém os valores reais retornados', async () => {
  let request;
  globalThis.fetch = async (url, options) => { request = {url, options}; return Response.json(valid); };
  const signal = new AbortController().signal;
  assert.deepEqual(await fetchMarketingSummary('token', signal), valid);
  assert.equal(request.url, '/.netlify/functions/analytics-summary');
  assert.equal(request.options.headers.Authorization, 'Bearer token');
  assert.equal(request.options.body, '{}'); assert.equal(request.options.signal, signal);
});
test('recusa respostas incompletas ou inválidas e diferencia sessão e permissão', async () => {
  for (const [body, status, message] of [[{}, 401, /session/], [{}, 403, /access/], [{}, 503, /unavailable/],
    [{...valid, visitors: null}, 200, /unavailable/], [{...valid, views: -1}, 200, /unavailable/],
    [{...valid, period: undefined}, 200, /unavailable/]]) {
    globalThis.fetch = async () => Response.json(body, {status});
    await assert.rejects(fetchMarketingSummary('token', new AbortController().signal), message);
  }
});
