import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import vm from 'node:vm';

const compiled = await build({ entryPoints:['src/lib/analytics/metrics.ts'], bundle:true, write:false, format:'iife', globalName:'metrics', platform:'browser' });
const script = compiled.outputFiles[0].text;
function runtime(url = 'https://aflorapreservada.com.br/') {
  const values = new Map(), handlers = {}, scripts = [];
  const location = new URL(url); location.reload = () => { location.reloaded = true; };
  const localStorage = { getItem: key => values.get(key) ?? null, setItem: (key,value) => values.set(key,value) };
  const window = { addEventListener: (name, fn) => { (handlers[name] ||= []).push(fn); }, removeEventListener:()=>{}, dispatchEvent: event => (handlers[event.type] || []).forEach(fn => fn()), dataLayer: [] };
  window.history = {state:{example:true}, replaceState: (_state, _unused, url) => { location.href = url; }};
  const document = { createElement: () => ({}), head: { appendChild: element => scripts.push(element) } };
  const context = { window, document, location, localStorage, URL, Event: class { constructor(type) { this.type = type; } }, console };
  vm.createContext(context); vm.runInContext(script, context);
  return { ...context, metrics:context.metrics, scripts, values, handlers };
}
const events = env => env.window.dataLayer.filter(item => item.event?.startsWith('aflora_'));
test('sem consentimento e com recusa não carrega GTM', () => {
  const x = runtime(); x.metrics.trackPage(); x.metrics.setConsent('rejected'); x.metrics.track('page_view');
  assert.equal(x.scripts.length, 0); assert.equal(events(x).length, 0);
});
test('aceitação inicializa contexto e retém eventos até a tag base', () => {
  const x = runtime(); x.metrics.setConsent('accepted'); x.metrics.trackPage(); x.metrics.trackPage();
  const ready = events(x)[0]; const contextIndex = x.window.dataLayer.findIndex(e => e.page_location && !e.event); assert.ok(contextIndex >= 0 && contextIndex < x.window.dataLayer.indexOf(ready)); assert.equal(ready.page_location, 'https://aflorapreservada.com.br/'); assert.equal(ready.page_title, 'Aflora'); assert.equal(ready.page_referrer, '');
  assert.equal(x.scripts.length, 1); assert.match(x.scripts[0].src, /GTM-PR98J939/);
  assert.deepEqual(events(x).map(x => x.event), ['aflora_analytics_ready']);
  events(x)[0].eventCallback(); assert.deepEqual(events(x).map(x => x.event), ['aflora_analytics_ready','aflora_page_view']);
  x.metrics.track('item_click', { item_id:'abc', item_name:'Peça' }); x.metrics.track('video_start', { video_id:'video01' });
  const final = events(x).at(-1); assert.equal(final.item_id, null); assert.equal(final.video_id,'video01');
});
test('não inicializa nem reescreve rota privada', () => {
  for (const url of ['https://aflorapreservada.com.br/admin','https://aflorapreservada.com.br/redefinir-senha#token']) {
    const x=runtime(url); x.metrics.setConsent('accepted'); x.metrics.trackPage(); assert.equal(x.scripts.length,0);
    assert.equal(x.location.href,url);
  }
});
test('limpa dados e identificadores externos antes de carregar GTM mantendo campanha segura e Preview', () => {
  const x=runtime('https://aflorapreservada.com.br/colecoes?elemento=agua&utm_source=chatgpt.com&utm_medium=qr&gclid=secret&fbclid=secret&email=ana%40example.com&gtm_debug=123#token');
  x.metrics.setConsent('accepted'); x.metrics.trackPage();
  assert.equal(x.location.href,'https://aflorapreservada.com.br/colecoes?elemento=agua&utm_source=chatgpt.com&utm_medium=qr&gtm_debug=123');
  assert.equal(x.scripts.length,1);
  assert.equal(events(x)[0].page_location,'https://aflorapreservada.com.br/colecoes?elemento=agua&utm_source=chatgpt.com&utm_medium=qr');
  assert.equal(x.window.history.state.example,true);
});
test('se replaceState falha, não carrega GTM', () => {
  const x=runtime('https://aflorapreservada.com.br/?email=test'); x.window.history.replaceState=()=>{throw new Error('blocked');};
  x.metrics.setConsent('accepted'); x.metrics.trackPage(); assert.equal(x.scripts.length,0);
});
test('histórico público inseguro é limpo e recarregado após desativar GA', () => {
  const x=runtime(); x.metrics.setConsent('accepted'); x.metrics.trackPage();
  x.location.href='https://aflorapreservada.com.br/colecoes?colecao=fe&token=segredo';
  for (const handler of x.handlers.popstate) handler();
  assert.equal(x.window['ga-disable-G-6BSG28MYMM'],true); assert.equal(x.location.reloaded,true);
  assert.equal(x.location.href,'https://aflorapreservada.com.br/colecoes?colecao=fe');
});
test('URL de campanha sem parâmetros aprovados continua medindo após descarte', () => {
  const x=runtime('https://aflorapreservada.com.br/?utm_source=desconhecido&utm_campaign=novidade&fbclid=abc');
  x.metrics.setConsent('accepted'); x.metrics.trackPage();
  assert.equal(x.location.href,'https://aflorapreservada.com.br/');
  assert.equal(x.scripts.length,1); events(x)[0].eventCallback();
  assert.equal(events(x).filter(e => e.event === 'aflora_page_view').length,1);
});
test('revogação desliga GA, persiste recusa e recarrega', () => {
  const x=runtime(); x.metrics.setConsent('accepted'); x.metrics.trackPage(); x.metrics.setConsent('rejected');
  assert.equal(x.window['ga-disable-G-6BSG28MYMM'],true); assert.equal(x.metrics.getConsent(),'rejected'); assert.equal(x.location.reloaded,true);
});
test('troca de coleção não duplica page_view e sequência não retém valores anteriores', () => {
  const x = runtime('https://aflorapreservada.com.br/colecoes?colecao=agua');
  x.metrics.setConsent('accepted'); x.metrics.trackPage(); events(x)[0].eventCallback();
  x.metrics.trackCollection('agua','Água'); x.metrics.trackCollection('agua','Água'); x.metrics.trackCollection('terra','Terra'); x.metrics.trackPage();
  const emitted = events(x); assert.equal(emitted.filter(e => e.event === 'aflora_page_view').length, 1);
  assert.equal(emitted.filter(e => e.event === 'aflora_collection_view').length, 2);
});
test('entrada pelo carrossel registra página antes da coleção e não duplica com efeitos repetidos', () => {
  const x = runtime(); x.metrics.setConsent('accepted'); x.metrics.trackPage(); events(x)[0].eventCallback();
  x.metrics.track('item_click', {item_id:'a1234567-1234-4321-abcd-123456789abc'});
  x.location.pathname = '/colecoes'; x.location.search = '?colecao=fe';
  x.metrics.trackCollection('fe','Fé'); x.metrics.trackPage(); x.metrics.trackCollection('fe','Fé');
  const emitted = events(x);
  assert.equal(emitted.filter(e => e.event === 'aflora_collection_view').length,1);
  assert.deepEqual(emitted.slice(-2).map(e => e.event),['aflora_page_view','aflora_collection_view']);
  x.metrics.trackCollection('agua','Água'); x.metrics.trackCollection('fe','Fé');
  assert.equal(events(x).filter(e => e.event === 'aflora_collection_view').length,3);
});
test('back para área privada desativa GA e recarrega', () => {
  const x = runtime(); x.metrics.setConsent('accepted'); x.metrics.trackPage(); x.location.pathname = '/admin';
  for (const handler of x.handlers.popstate) handler();
  assert.equal(x.window['ga-disable-G-6BSG28MYMM'], true); assert.equal(x.location.reloaded, true);
});

test('Tag Assistant com gtm_debug numérico é permitido sem entrar no contexto', () => {
  const x = runtime('https://aflorapreservada.com.br/video01?gtm_debug=123456789');
  x.metrics.setConsent('accepted'); x.metrics.trackPage();
  assert.equal(x.scripts.length, 1); assert.equal(events(x)[0].page_location, 'https://aflorapreservada.com.br/video01');
});
