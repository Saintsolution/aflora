import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAnalyticsSummary } from '../netlify/functions/analytics-summary.mjs';

const env = { SUPABASE_URL: 'https://pgzxphalazwsgizfsvkz.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
  AFLORA_GA_CLIENT_ID: 'client-id', AFLORA_GA_CLIENT_SECRET: 'client-secret', AFLORA_GA_REFRESH_TOKEN: 'refresh-token' };
const event = { httpMethod: 'POST', headers: { origin: 'https://aflorapreservada.com.br', authorization: 'Bearer test.jwt.token', 'content-type': 'application/json' }, body: '{}' };
const json = (data, status = 200) => new Response(JSON.stringify(data), { status });
const report = { metricHeaders: ['totalUsers', 'sessions', 'screenPageViews'].map(name => ({ name })), rowCount: 1,
  rows: [{ metricValues: ['12', '20', '31'].map(value => ({ value })) }], metadata: { timeZone: 'America/Sao_Paulo' } };
function setup({ admin = true, userStatus = 200, config = env, analyticsReport = report, tokenStatus = 200 } = {}) {
  const calls = [];
  const handler = createAnalyticsSummary({ env: config, fetchImpl: async (url, options) => {
    calls.push({ url, options });
    if (url.endsWith('/auth/v1/user')) return json({ id: 'admin' }, userStatus);
    if (url.endsWith('/rpc/is_admin')) return json(admin);
    if (url === 'https://oauth2.googleapis.com/token') return json({ access_token: 'access-token' }, tokenStatus);
    return json(analyticsReport);
  } });
  return { handler, calls };
}
test('bloqueia chamadas inválidas e não consulta Google sem autenticação administrativa', async () => {
  for (const [opts, patch, status] of [[{}, {httpMethod:'GET'}, 405], [{}, {headers:{...event.headers,origin:'https://evil.example'}}, 403],
    [{}, {headers:{...event.headers,authorization:''}}, 401], [{}, {body:'{"property":"other"}'}, 400],
    [{userStatus:401}, {}, 401], [{admin:false}, {}, 403], [{admin:'true'}, {}, 403]]) {
    const {handler,calls}=setup(opts); assert.equal((await handler({...event,...patch})).statusCode,status);
    assert.ok(calls.every(c => c.url.startsWith(env.SUPABASE_URL)));
  }
});
test('consulta GA4 fixa com OAuth e resposta sanitizada', async () => {
  const {handler,calls}=setup(); const result=await handler(event);
  assert.equal(result.statusCode,200); assert.equal(result.headers['Cache-Control'],'no-store');
  assert.deepEqual(JSON.parse(result.body),{ok:true,period:{start:'6daysAgo',end:'today',timeZone:'America/Sao_Paulo'},visitors:12,sessions:20,views:31,subjectToThresholding:false});
  assert.equal(calls[2].url, 'https://oauth2.googleapis.com/token');
  assert.deepEqual(Object.fromEntries(new URLSearchParams(calls[2].options.body)), { grant_type: 'refresh_token', client_id: 'client-id', client_secret: 'client-secret', refresh_token: 'refresh-token' });
  assert.equal(calls[3].options.headers.Authorization, 'Bearer access-token');
  assert.equal(calls[3].url,'https://analyticsdata.googleapis.com/v1beta/properties/567750520:runReport');
  assert.deepEqual(JSON.parse(calls[3].options.body),{dateRanges:[{startDate:'6daysAgo',endDate:'today'}],metrics:['totalUsers','sessions','screenPageViews'].map(name=>({name}))});
  for (const secret of ['access-token', 'client-secret', 'refresh-token']) assert.ok(!result.body.includes(secret));
});
test('resultado vazio é zero; falhas de configuração, token e contrato não vazam detalhes', async () => {
  const empty=setup({analyticsReport:{metricHeaders:report.metricHeaders,rowCount:0}});
  assert.equal(JSON.parse((await empty.handler(event)).body).visitors,0);
  for (const [opts,status] of [[{config:{...env,AFLORA_GA_REFRESH_TOKEN:''}},503],[{tokenStatus:500},502],
    [{analyticsReport:{...report,rows:[{metricValues:[{value:'secret'}]}]}},502]]) {
    const {handler}=setup(opts); const result=await handler(event); assert.equal(result.statusCode,status);
    for (const secret of ['access-token', 'client-secret', 'refresh-token', 'secret']) assert.ok(!result.body.includes(secret));
  }
});

test('renova o token em cada consulta autorizada', async () => {
  const { handler, calls } = setup();
  assert.equal((await handler(event)).statusCode, 200);
  assert.equal((await handler(event)).statusCode, 200);
  assert.equal(calls.filter(c => c.url === 'https://oauth2.googleapis.com/token').length, 2);
});
