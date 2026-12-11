import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
const compile = async entry => { const result=await build({entryPoints:[entry],bundle:true,write:false,format:'esm',platform:'node'}); return import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`); };
const {periodBounds,parseMoney,summarize} = await compile('src/lib/commercial.ts');
const {readCommercial,saveCommercial,deleteCommercial} = await compile('src/lib/commercialStore.ts');
test('períodos incluem hoje em São Paulo e atravessam mês e ano',()=>{
 const now=new Date('2027-01-01T01:30:00Z');
 assert.deepEqual(periodBounds('today',now),{start:'2026-12-31',end:'2026-12-31'});
 assert.deepEqual(periodBounds('7',now),{start:'2026-12-25',end:'2026-12-31'});
 assert.deepEqual(periodBounds('30',now),{start:'2026-12-02',end:'2026-12-31'});
 assert.deepEqual(periodBounds('90',now),{start:'2026-10-03',end:'2026-12-31'});
});
test('converte centavos e rejeita valores inválidos',()=>{
 for(const [input,expected] of [['12,34',1234],['0',0],['1.2',120],['99999999,99',9999999999],['-1',null],['1,234',null],['1.000,00',null],['',null],['100000000',null]]) assert.equal(parseMoney(input),expected);
});
test('resume vendas e investimentos por coleção, canal e mês sem atribuir lucro ou retorno de anúncios',()=>{
 const sales=[{sale_date:'2026-12-01',collection:'agua',sales_channel:'loja',quantity:2,total_cents:10000},{sale_date:'2026-12-02',collection:'agua',sales_channel:'direto',quantity:1,total_cents:5000},{sale_date:'2026-11-30',collection:'fe',sales_channel:'loja',quantity:1,total_cents:2000}];
 const investments=[{investment_date:'2026-12-02',amount_cents:5000}]; const result=summarize(sales,investments);
 assert.equal(result.revenue,17000); assert.equal(result.quantity,4); assert.equal(result.average,4250); assert.equal(result.ratio,3.4);
 assert.deepEqual(result.collections.agua,{quantity:3,cents:15000}); assert.deepEqual(result.channels.loja,{quantity:3,cents:12000}); assert.deepEqual(result.months['2026-12'],{revenue:15000,spent:5000});
 const empty=summarize([],[]); assert.equal(empty.average,null); assert.equal(empty.ratio,null); assert.equal(empty.revenue,0);
});
test('leitura pagina e escrita verifica que o registro foi realmente afetado',async()=>{
 const pages=[]; const client={from(table){return {select(){return {gte(){return this},lte(){return this},order(){return this},async range(from,to){pages.push([table,from,to]);return {data:from===0?Array.from({length:500},(_,id)=>({id})): [{id:500}],error:null}}}},insert(){return {select:async()=>({data:[{id:'1'}],error:null})}},update(){return {eq(){return {select:async()=>({data:[{id:'1'}],error:null})}}}},delete(){return {eq(){return {select:async()=>({data:[],error:null})}}}}};}};
 assert.equal((await readCommercial(client,'marketing_sales','sale_date','2026-01-01','2026-12-31')).length,501); assert.deepEqual(pages.map(p=>p.slice(1)),[[0,499],[500,999]]);
 await saveCommercial(client,'marketing_sales',{},null); await saveCommercial(client,'marketing_sales',{},'1'); await assert.rejects(deleteCommercial(client,'marketing_sales','1'),/delete_failed/);
});
