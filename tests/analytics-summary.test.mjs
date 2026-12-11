import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAnalyticsSummary } from '../netlify/functions/analytics-summary.mjs';
const env = { SUPABASE_URL:'https://pgzxphalazwsgizfsvkz.supabase.co', SUPABASE_PUBLISHABLE_KEY:'sb_publishable_test', AFLORA_GA_CLIENT_ID:'client', AFLORA_GA_CLIENT_SECRET:'secret', AFLORA_GA_REFRESH_TOKEN:'refresh' };
const event = { httpMethod:'POST', headers:{ origin:'https://aflorapreservada.com.br', authorization:'Bearer test.jwt', 'content-type':'application/json' }, body:'{}' };
const metrics = ['totalUsers','sessions','screenPageViews'];
function setup({admin=true, tokenStatus=200, invalid=false, userStatus=200, config=env, empty=false, optionalFail=false, videoFail=false, videoRows=null, acquisitionRows=null, clickRows=null, acquisitionFail=false, clicksFail=false, clicksThreshold=false, realtimeFail=false, previousFail=false, previousEmpty=false, previousThreshold=false}={}) {
 const calls=[];
 const handler=createAnalyticsSummary({env:config, fetchImpl:async (url,options)=>{
  calls.push({url,options});
  if(url.endsWith('/auth/v1/user')) return Response.json({id:'user'}, {status:userStatus});
  if(url.endsWith('/rpc/is_admin')) return Response.json(admin);
  if(url.includes('oauth2.googleapis.com')) return Response.json({access_token:'access'}, {status:tokenStatus});
  if(url.endsWith(':runRealtimeReport')) {
   if(realtimeFail) return Response.json({}, {status:500});
   const body=JSON.parse(options.body), dims=body.dimensions.map(d=>d.name), names=body.metrics.map(m=>m.name);
   return Response.json({metricHeaders:names.map(name=>({name})), ...(dims.length?{dimensionHeaders:dims.map(name=>({name}))}:{}),rowCount:dims.length?3:1,rows:dims.length?['item_impression','collection_view','store_click'].map((name,i)=>({dimensionValues:[{value:name}],metricValues:[{value:String(i+2)}]})):[{metricValues:[{value:'4'},{value:'7'}]}]});
  }
  const body=JSON.parse(options.body), dims=body.dimensions?.map(x=>x.name) ?? [], names=body.metrics.map(x=>x.name);
  const previousReport = !dims.length && body.dateRanges?.[0]?.endDate !== 'today';
  if(previousReport && previousFail) return Response.json({}, {status:500});
  if(previousReport && previousEmpty) return Response.json({metricHeaders:names.map(name=>({name})),rowCount:0});
  if(previousReport && previousThreshold) return Response.json({metricHeaders:names.map(name=>({name})),rowCount:1,rows:[{metricValues:names.map(()=>({value:'2'}))}],metadata:{subjectToThresholding:true}});
  if(dims.includes('sessionCampaignName')) {
   const isClicks=!!body.dimensionFilter;
   if((isClicks && clicksFail) || (!isClicks && acquisitionFail)) return Response.json({}, {status:400});
   const rows=(isClicks ? clickRows : acquisitionRows);
   if(rows) return Response.json({metricHeaders:names.map(name=>({name})),dimensionHeaders:dims.map(name=>({name})),rowCount:rows.length,rows:rows.map(({dims,values})=>({dimensionValues:dims.map(value=>({value})),metricValues:values.map(value=>({value:String(value)}))})),metadata:{subjectToThresholding:isClicks && clicksThreshold}});
  }
  if(videoFail && dims.includes('customEvent:video_id')) return Response.json({}, {status:400});
  if(videoRows && dims.includes('customEvent:video_id')) return Response.json({metricHeaders:names.map(name=>({name})),dimensionHeaders:dims.map(name=>({name})),rowCount:videoRows.length,rows:videoRows.map(([event,id,title,percent,value])=>({dimensionValues:[event,id,title,percent].map(value=>({value})),metricValues:[{value:String(value)}]}))});
  if(optionalFail && dims.includes('customEvent:item_id')) return Response.json({}, {status:400});
  if(empty) return Response.json({metricHeaders:names.map(name=>({name})), ...(dims.length?{dimensionHeaders:dims.map(name=>({name}))}:{}), rowCount:0});
  const values=names.map((_,i)=>({value:invalid?'secret':String(i+2)}));
  return Response.json({metricHeaders:names.map(name=>({name})), ...(dims.length?{dimensionHeaders:dims.map(name=>({name}))}:{}), rowCount:1, rows:[{metricValues:values,...(dims.length?{dimensionValues:dims.map(name=>({value:name==='date'?'20261210':name==='sessionSource'?'google':name==='eventName'?(dims.includes('customEvent:video_id')?'video_start':dims.includes('customEvent:item_id')?'item_impression':dims.includes('customEvent:collection_id')?'collection_view':'store_click'):name==='customEvent:video_id'?'video01':name==='customEvent:video_title'?'Vídeo':name==='customEvent:video_percent'?'(not set)':name==='customEvent:item_id'?'a1234567-1234-4321-abcd-123456789abc':name==='customEvent:item_name'?'Peça':name==='customEvent:collection_id'?'agua':name==='customEvent:collection_name'?'Água':'organic'}))}:{})}], metadata:{timeZone:'America/Sao_Paulo'}});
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
  const reports=calls.filter(c=>c.url.includes('analyticsdata')); assert.equal(reports.length,period === 'today' ? 9 : 10);
  for(const report of reports){ assert.equal(report.url,'https://analyticsdata.googleapis.com/v1beta/properties/567750520:runReport'); const range=JSON.parse(report.options.body).dateRanges[0]; if(range.endDate==='today') assert.equal(range.startDate,start); else { assert.equal(range.startDate,`${Number(period)*2-1}daysAgo`); assert.equal(range.endDate,`${period}daysAgo`); } }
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

test('agrega eventos de vídeo e calcula taxas sem dividir por zero',async()=>{
 const rows=[['video_start','v1','Vídeo','(not set)',10],['video_progress','v1','Vídeo','25',8],['video_progress','v1','Vídeo','50',6],['video_progress','v1','Vídeo','75',4],['video_complete','v1','Vídeo','(not set)',3],['cta_impression','v1','Vídeo','(not set)',4],['cta_click','v1','Vídeo','(not set)',2],['video_complete','v2','Outro','(not set)',1]];
 const {handler,calls}=setup({videoRows:rows}); const data=JSON.parse((await handler({...event,body:'{"period":"30"}'})).body);
 assert.deepEqual(data.videos[0],{id:'v1',title:'Vídeo',plays:10,progress25:8,progress50:6,progress75:4,completions:3,ctaImpressions:4,ctaClicks:2,completionRate:.3,clickRate:.5});
 assert.equal(data.videos[1].completionRate,null); assert.equal(data.videos[1].clickRate,null);
 const req=JSON.parse(calls.find(c=>c.url.includes('analyticsdata') && JSON.parse(c.options.body).dimensions?.some(d=>d.name==='customEvent:video_id')).options.body);
 assert.equal(req.dateRanges[0].startDate,'29daysAgo'); assert.deepEqual(req.dimensionFilter.filter.inListFilter.values,['video_start','video_progress','video_complete','cta_impression','cta_click']);
});
test('vídeos indisponíveis ou marcos sem identificação não inventam números',async()=>{
 const failed=JSON.parse((await setup({videoFail:true}).handler(event)).body); assert.equal(failed.videos,null); assert.equal(failed.videoPartial,false);
 for(const opts of [{videoRows:[['video_progress','v1','Vídeo','(not set)',2]]},{videoRows:[['video_start','(not set)','Vídeo','(not set)',2]]}]) {const data=JSON.parse((await setup(opts).handler(event)).body); assert.deepEqual(data.videos,[]); assert.equal(data.videoPartial,true); assert.equal(data.visitors,2);}
 assert.deepEqual(JSON.parse((await setup({empty:true}).handler(event)).body).videos,[]);
});

test('consulta aquisição e associa cliques pela combinação de dimensões de sessão',async()=>{
 const dims=['instagram','cpc','primavera','arte1']; const dims2=['facebook','organic','colecao','arte2'];
 const {handler,calls}=setup({acquisitionRows:[{dims,values:[9,10,7]},{dims:dims2,values:[1,0,0]}],clickRows:[{dims,values:[3]}]});
 const data=JSON.parse((await handler({...event,body:'{"period":"90"}'})).body);
 assert.deepEqual(data.acquisition,[{source:'instagram',medium:'cpc',campaign:'primavera',content:'arte1',visitors:9,sessions:10,engagedSessions:7,engagementRate:.7,storeClicks:3},{source:'facebook',medium:'organic',campaign:'colecao',content:'arte2',visitors:1,sessions:0,engagedSessions:0,engagementRate:null,storeClicks:0}]);
 const reports=calls.filter(c=>c.url.includes('analyticsdata')).map(c=>JSON.parse(c.options.body)).filter(b=>b.dimensions?.some(d=>d.name==='sessionCampaignName')); assert.equal(reports.length,2); assert.ok(reports.every(r=>r.dateRanges[0].startDate==='89daysAgo')); assert.deepEqual(reports[1].dimensionFilter.filter.inListFilter.values,['store_click']);
});
test('falhas e limites do GA4 não inventam cliques ou suprimem módulos anteriores',async()=>{
 const acquisitionRows=[{dims:['instagram','social','campanha','conteudo'],values:[1,1,1]}];
 for(const opts of [{clicksFail:true},{clicksThreshold:true,clickRows:[]}]) { const data=JSON.parse((await setup({...opts,acquisitionRows}).handler(event)).body); assert.equal(data.acquisition[0].storeClicks,null); assert.equal(data.visitors,2); }
 const unavailable=JSON.parse((await setup({acquisitionFail:true}).handler(event)).body); assert.equal(unavailable.acquisition,null); assert.equal(unavailable.visitors,2);
});

test('vídeos válidos sobrevivem a linhas incompatíveis e diagnóstico é agregado',async()=>{
 const original=console.info, logs=[]; console.info=(...args)=>logs.push(args);
 try {const rows=[['video_start','v1','Vídeo','(not set)',3],['video_progress','v1','Vídeo','(not set)',2],['video_start','(not set)','privado','(not set)',2],['video_complete','v1','Vídeo','(not set)','inválido']]; const data=JSON.parse((await setup({videoRows:rows}).handler(event)).body);
 assert.equal(data.videoPartial,true); assert.equal(data.videos[0].plays,3); assert.equal(data.videos.length,1);
 const log=logs.find(x=>x[0]==='[analytics-summary] videos rows'); assert.deepEqual(log[1],{received:4,accepted:1,discarded:3}); assert.ok(!JSON.stringify(logs).includes('privado'));
 } finally {console.info=original;}
});
test('tempo real exige administração e consulta janela fixa independente do histórico',async()=>{
 const denied=setup({admin:false}); assert.equal((await denied.handler({...event,body:'{"mode":"realtime"}'})).statusCode,403); assert.ok(denied.calls.every(c=>c.url.startsWith(env.SUPABASE_URL)));
 const {handler,calls}=setup(); const response=await handler({...event,body:'{"mode":"realtime"}'}); assert.deepEqual(JSON.parse(response.body),{ok:true,activeUsers:4,views:7,impressions:2,collections:3,storeClicks:4});
 const requests=calls.filter(c=>c.url.includes('analyticsdata')); assert.equal(requests.length,2); for(const req of requests) { assert.ok(req.url.endsWith(':runRealtimeReport')); assert.deepEqual(JSON.parse(req.options.body).minuteRanges,[{startMinutesAgo:29,endMinutesAgo:0}]); }
 assert.equal((await handler({...event,body:'{"mode":"realtime","period":"7"}'})).statusCode,400);
 assert.equal((await setup({realtimeFail:true}).handler({...event,body:'{"mode":"realtime"}'})).statusCode,502);
});

test('comparação usa período anterior equivalente e não impede o relatório em falhas',async()=>{
 for(const [period,expected] of [['7',{startDate:'13daysAgo',endDate:'7daysAgo'}],['30',{startDate:'59daysAgo',endDate:'30daysAgo'}],['90',{startDate:'179daysAgo',endDate:'90daysAgo'}]]) { const {handler,calls}=setup(); const data=JSON.parse((await handler({...event,body:JSON.stringify({period})})).body); assert.deepEqual(data.previous,{visitors:2,sessions:3,views:4}); assert.ok(calls.some(c=>c.url.endsWith(':runReport') && JSON.stringify(JSON.parse(c.options.body).dateRanges[0])===JSON.stringify(expected))); }
 for(const opts of [{previousFail:true},{previousEmpty:true},{previousThreshold:true}]) { const data=JSON.parse((await setup(opts).handler(event)).body); assert.equal(data.previous,null); assert.equal(data.visitors,2); }
 assert.equal(JSON.parse((await setup().handler({...event,body:'{"period":"today"}'})).body).previous,null);
});
