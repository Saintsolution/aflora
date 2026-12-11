import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
const result=await build({entryPoints:['src/lib/marketing.ts'],bundle:true,write:false,format:'esm',platform:'node'});
const {fetchMarketingSummary}=await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);
const valid={ok:true,visitors:12,sessions:20,views:31,period:{start:'6daysAgo',end:'today',timeZone:'America/Sao_Paulo'},products:[],collections:[],storeClicks:0,videos:[],videoPartial:false,previous:null,acquisition:[],daily:[{date:'20261210',visitors:12,sessions:20,views:31}],sources:[{source:'google',medium:'organic',sessions:20}],subjectToThresholding:false};
test('envia período e sessão e mantém dados recebidos',async()=>{let request; globalThis.fetch=async(url,options)=>{request={url,options};return Response.json(valid)}; const signal=new AbortController().signal; assert.deepEqual(await fetchMarketingSummary('token',signal,'7'),valid); assert.equal(request.options.body,'{"period":"7"}'); assert.equal(request.options.headers.Authorization,'Bearer token'); assert.equal(request.options.signal,signal);});
test('rejeita respostas inválidas e diferencia sessão e permissão',async()=>{for(const [body,status,message] of [[{},401,/session/],[{},403,/access/],[{},503,/unavailable/],[{...valid,acquisition:[{source:'x'}]},200,/unavailable/],[{...valid,videos:[{id:'x'}]},200,/unavailable/],[{...valid,daily:null},200,/unavailable/],[{...valid,sources:[{source:'x',medium:'y',sessions:-1}]},200,/unavailable/],[{...valid,period:undefined},200,/unavailable/]]){globalThis.fetch=async()=>Response.json(body,{status}); await assert.rejects(fetchMarketingSummary('token',new AbortController().signal),message);}});

test('consulta dados recentes separadamente e valida a resposta', async()=>{
 const {fetchRealtimeSummary}=await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);
 let request; globalThis.fetch=async(url,options)=>{request={url,options};return Response.json({ok:true,activeUsers:1,views:2,impressions:3,collections:4,storeClicks:5});};
 assert.equal((await fetchRealtimeSummary('token',new AbortController().signal)).activeUsers,1); assert.equal(request.options.body,'{"mode":"realtime"}');
 globalThis.fetch=async()=>Response.json({ok:true,activeUsers:-1}); await assert.rejects(fetchRealtimeSummary('token',new AbortController().signal),/unavailable/);
});
