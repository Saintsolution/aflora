import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAnalyticsSummary } from '../netlify/functions/analytics-summary.mjs';
const env = { SUPABASE_URL:'https://pgzxphalazwsgizfsvkz.supabase.co', SUPABASE_PUBLISHABLE_KEY:'sb_publishable_test', AFLORA_GA_CLIENT_ID:'client', AFLORA_GA_CLIENT_SECRET:'secret', AFLORA_GA_REFRESH_TOKEN:'refresh' };
const event = { httpMethod:'POST', headers:{ origin:'https://aflorapreservada.com.br', authorization:'Bearer test.jwt', 'content-type':'application/json' }, body:'{}' };
const metrics = ['totalUsers','sessions','screenPageViews'];
function setup({admin=true, tokenStatus=200, invalid=false, userStatus=200, config=env, empty=false, optionalFail=false}={}) {
 const calls=[];
 const handler=createAnalyticsSummary({env:config, fetchImpl:async (url,options)=>{
  calls.push({url,options});
  if(url.endsWith('/auth/v1/user')) return Response.json({id:'user'}, {status:userStatus});
  if(url.endsWith('/rpc/is_admin')) return Response.json(admin);
  if(url.includes('oauth2.googleapis.com')) return Response.json({access_token:'access'}, {status:tokenStatus});
  const body=JSON.parse(options.body), dims=body.dimensions?.map(x=>x.name) ?? [], names=body.metrics.map(x=>x.name);
  if(optionalFail && dims.includes('customEvent:item_id')) return Response.json({}, {status:400});
  if(empty) return Response.json({metricHeaders:names.map(name=>({name})), ...(dims.length?{dimensionHeaders:dims.map(name=>({name}))}:{}), rowCount:0});
  const values=names.map((_,i)=>({value:invalid?'secret':String(i+2)}));
  return Response.json({metricHeaders:names.map(name=>({name})), ...(dims.length?{dimensionHeaders:dims.map(name=>({name}))}:{}), rowCount:1, rows:[{metricValues:values,...(dims.length?{dimensionValues:dims.map(name=>({value:name==='date'?'20261210':name==='sessionSource'?'google':name==='eventName'?(dims.includes('customEvent:item_id')?'item_impression':dims.includes('customEvent:collection_id')?'collection_view':'store_click'):name==='customEvent:item_id'?'a1234567-1234-4321-abcd-123456789abc':name==='customEvent:item_name'?'Peça':name==='customEvent:collection_id'?'agua':name==='customEvent:collection_name'?'Água':'organic'}))}:{})}], metadata:{timeZone:'America/Sao_Paulo'}});
 }}); return {handler,calls};
}
test('protege a função e rejeita períodos e parâmetros inválidos',async()=>{
 for(const [options,patch,status] of [[{}, {httpMethod:'GET'},405],[{}, {headers:{...event.headers,origin:'https://invalid.test'}},403],[{}, {headers:{...event.headers,authorization:''}},401],[{}, {body:'{"period":"365"}'},400],[{}, {body:'{"property":"other"}'},400],[{admin:false},{},403],[{admin:'true'},{},403],[{userStatus:401},{},401]]) {
  const {handler,calls}=setup(options); assert.equal((await handler({...event,...patch})).statusCode,status); assert.ok(calls.every(c=>c.url.startsWith(env.SUPABASE_URL)));
 }
});
test('consulta totais, série diária e origens para cada período permitido',async()=>{
 for(const [period,start] of [['today','today'],['7','6daysAgo'],['30','29daysAgo'],['90','89daysAgo']]) {
  const {handler,calls}=setup(); const result=await handler({...event,body:JSON.stringify({period})}); assert.equal(result.statusCode,200);
  const data=JSON.parse(result.body); assert.equal(data.period.start,start); assert.deepEqual([data.visitors,data.sessions,data.views],[2,3,4]);
  assert.deepEqual(data.daily,[{date:'20261210',visitors:2,sessions:3,views:4}]); assert.deepEqual(data.sources,[{source:'google',medium:'organic',sessions:2}]);
  const token=calls.find(c=>c.url.includes('oauth2')); assert.equal(new URLSearchParams(token.options.body).get('grant_type'),'refresh_token');
  const reports=calls.filter(c=>c.url.includes('analyticsdata')); assert.equal(reports.length,6);
  for(const report of reports){ assert.equal(report.url,'https://analyticsdata.googleapis.com/v1beta/properties/567750520:runReport'); assert.equal(JSON.parse(report.options.body).dateRanges[0].startDate,start); }
  assert.deepEqual(JSON.parse(reports[0].options.body).metrics.map(m=>m.name),metrics);
  assert.deepEqual(data.products,[{id:'a1234567-1234-4321-abcd-123456789abc',name:'Peça',impressions:2,clicks:0,ctr:0}]);
  assert.deepEqual(data.collections,[{id:'agua',name:'Água',views:2}]); assert.equal(data.storeClicks,2);
  assert.equal(result.headers['Cache-Control'],'no-store');
  assert.deepEqual(Object.fromEntries(new URLSearchParams(token.options.body)),{grant_type:'refresh_token',client_id:'client',client_secret:'secret',refresh_token:'refresh'});
  assert.ok(!result.body.includes('secret')); assert.ok(!result.body.includes('access'));
 }
});
test('falhas e dados inválidos retornam erro seguro',async()=>{
 for(const options of [{tokenStatus:500},{invalid:true}]) { const {handler}=setup(options); const result=await handler(event); assert.equal(result.statusCode,502); assert.ok(!result.body.includes('secret')); }
});
test('renova o token a cada consulta administrativa',async()=>{const {handler,calls}=setup(); await handler(event); await handler(event); assert.equal(calls.filter(c=>c.url.includes('oauth2')).length,2);});

test('resultado vazio e dimensão indisponível preservam o resumo',async()=>{
 const empty=await setup({empty:true}).handler(event); const zero=JSON.parse(empty.body); assert.equal(zero.visitors,0); assert.deepEqual(zero.products,[]); assert.equal(zero.storeClicks,0);
 const unavailable=JSON.parse((await setup({optionalFail:true}).handler(event)).body); assert.equal(unavailable.products,null); assert.equal(unavailable.visitors,2);
});
test('configuração ausente é recusada sem chamar Google',async()=>{ const {handler,calls}=setup({config:{...env,AFLORA_GA_REFRESH_TOKEN:''}}); assert.equal((await handler(event)).statusCode,503); assert.ok(calls.every(c=>c.url.startsWith(env.SUPABASE_URL))); });
