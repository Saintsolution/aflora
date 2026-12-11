import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

const source = await readFile(new URL('../src/lib/analytics/sanitize.ts', import.meta.url), 'utf8');
const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext } }).outputText;
const { sanitizeAnalyticsUrl, sanitizePublicBrowserUrl, isPublicAnalyticsPath } = await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);
const origin = 'https://aflorapreservada.com.br';

test('rotas privadas, desconhecidas e externas não são elegíveis', () => {
  for (const path of ['/admin', '/redefinir-senha', '/desconhecida']) assert.equal(isPublicAnalyticsPath(path), false);
  assert.equal(sanitizeAnalyticsUrl('https://outro.example/', origin), null);
});

test('campanhas e QR seguros sobrevivem; identificadores externos e Preview inválido são removidos', () => {
  const url='/colecoes?colecao=fe&utm_source=chatgpt.com&utm_medium=qr&utm_campaign=aflora_video01&gclid=abc&fbclid=def&token=private&gtm_debug=123';
  assert.equal(sanitizePublicBrowserUrl(url,origin),`${origin}/colecoes?colecao=fe&utm_source=chatgpt.com&utm_medium=qr&utm_campaign=aflora_video01&gtm_debug=123`);
  assert.equal(sanitizePublicBrowserUrl('/?utm_source=foo&utm_campaign=ana%40example.com&gtm_debug=bad',origin),`${origin}/`);
  assert.equal(sanitizePublicBrowserUrl('/redefinir-senha#access_token=test',origin),null);
});

test('preserva campanha controlada e remove informações arbitrárias', () => {
  const actual = sanitizeAnalyticsUrl('/colecoes?colecao=agua&utm_campaign=aflora_video01&utm_content=video01&email=teste%40exemplo.com&utm_term=11999999999#token', origin);
  assert.equal(actual, `${origin}/colecoes?colecao=agua&utm_campaign=aflora_video01&utm_content=video01`);
});

test('exportação GTM possui os identificadores e eventos esperados', async () => {
  const file = JSON.parse(await readFile(new URL('../GTM-AFLORA-VALIDADO.json', import.meta.url), 'utf8'));
  const version = file.containerVersion;
  assert.equal(version.container.publicId, 'GTM-PR98J939');
  assert.equal(version.tag.length, 11);
  assert.equal(version.variable.length, 13);
  assert.equal(version.trigger.length, 12);
  assert.ok(version.tag.every(tag => tag.consentSettings?.consentStatus === 'NEEDED'));
  const names = version.tag.flatMap(tag => tag.parameter?.filter(p => p.key === 'eventName').map(p => p.value) ?? []).sort();
  assert.deepEqual(names, ['page_view','collection_view','item_impression','item_click','store_click','video_start','video_progress','video_complete','cta_impression','cta_click'].sort());
});
