import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
const result = await build({entryPoints:['src/lib/analytics/products.ts'],bundle:true,write:false,format:'esm',platform:'node'});
const { safeProductName, productMetrics } = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);
test('nomes públicos do catálogo são reconhecíveis e identificados pelo id', () => {
  assert.equal(safeProductName('Brinco Amor-Perfeito (BR00059AR)'), 'Brinco Amor-Perfeito');
  assert.equal(safeProductName('Colar Três Folhas Secas gota G (COL0006TR)'), 'Colar Três Folhas Secas gota G');
  const metrics = productMetrics({id:'https://example.com/produtos/a/',catalog_id:'A1234567-1234-4321-ABCD-123456789ABC',name:'Colar Alecrim (COL00054TR)',collection:'terra'}, 'carrossel');
  assert.equal(metrics.item_id,'a1234567-1234-4321-abcd-123456789abc'); assert.equal(metrics.item_name,'Colar Alecrim');
});
test('identificador persistente é igual nos três eventos e URLs não vazam como ID', () => {
  const piece = {id:'https://example.com/produtos/colar/',catalog_id:'a1234567-1234-4321-abcd-123456789abc',name:'Colar Pimenta gota G',collection:'fe'};
  for (const list of ['carrossel','colecoes']) assert.equal(productMetrics(piece,list).item_id,piece.catalog_id);
  assert.equal(productMetrics({...piece,catalog_id:undefined},'colecoes').item_id,null);
  assert.equal(productMetrics({...piece,catalog_id:'invalid'},'colecoes').item_id,null);
});
test('dados de contato, identificadores e credenciais recebem fallback', () => {
  for (const value of ['Colar ana@email.com','Colar (21999999999)','Colar CPF 123.456.789-00','Colar https://example.com','Colar token secreto','']) assert.equal(safeProductName(value), 'Peça Aflora');
});
