'use strict';
const { test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const crm = require('../api/crm.js');
const leads = require('../api/leads.js');
const { validate } = require('../server/model.cjs');
const originalFetch = global.fetch;
const originalEnv = { ...process.env };
const id = '10000000-0000-4000-8000-000000000001';
let calls;
beforeEach(() => {
  calls = [];
  process.env.SUPABASE_URL='https://feedback-test.supabase.co';
  process.env.SUPABASE_PUBLISHABLE_KEY='sb_publishable_test';
  process.env.SUPABASE_SECRET_KEY='sb_secret_test';
  delete process.env.APP_ORIGIN; delete process.env.VERCEL; delete process.env.NODE_ENV;
});
afterEach(() => { global.fetch=originalFetch; for(const key of Object.keys(process.env)) if(!(key in originalEnv)) delete process.env[key]; Object.assign(process.env,originalEnv); });
function upstream(handler,role='owner') {
  global.fetch=async(url,options={})=>{
    calls.push({url,options});
    let value;
    if(handler) value=await handler(url,options);
    if(value!==undefined) return value instanceof Response ? value : Response.json(value);
    if(url.includes('/auth/v1/user')) return Response.json({id,email:'owner@example.com'});
    if(url.includes('/crm_profiles')) return Response.json([{id,name:'Studio Owner',role,active:true}]);
    return Response.json([]);
  };
}
async function invoke(handler,{action='session',method='GET',body,origin='http://localhost:3000',cookie='feedback_access=test-user-token',headers={}}={}) {
  const req={method,url:`/api/crm?action=${action}`,headers:{host:'localhost:3000',origin,'content-type':'application/json',cookie,...headers},body,socket:{remoteAddress:'127.0.0.1'}};
  const result={headers:{}};
  const res={setHeader(key,value){result.headers[key.toLowerCase()]=value;},set statusCode(value){result.status=value;},end(text){result.body=JSON.parse(text);}};
  await handler(req,res);return result;
}
test('unauthenticated visitors cannot fetch CRM data',async()=>{
  upstream();const response=await invoke(crm,{action:'data',cookie:''});
  assert.equal(response.status,401);assert.equal(calls.length,0);
});
test('cross-origin writes are rejected before contacting Supabase',async()=>{
  upstream();const response=await invoke(crm,{action:'save',method:'POST',origin:'https://attacker.example',body:{}});
  assert.equal(response.status,403);assert.equal(calls.length,0);
});
test('missing Origin cannot mutate a session',async()=>{
  upstream();const denied=await invoke(crm,{action:'logout',method:'POST',origin:''});assert.equal(denied.status,403);assert.equal(calls.length,0);
});
test('method allowlist prevents GET mutations',async()=>{
  upstream();const response=await invoke(crm,{action:'save'});assert.equal(response.status,405);assert.equal(calls.length,0);
});
test('missing database configuration fails closed',async()=>{
  delete process.env.SUPABASE_URL;
  const response=await invoke(crm);assert.equal(response.status,503);assert.match(response.body.error,/configurer/);
});
test('login sets HttpOnly cookies and never returns tokens to JavaScript',async()=>{
  process.env.NODE_ENV='production';
  upstream(url=>url.includes('grant_type=password')?{access_token:'access-private',refresh_token:'refresh-private',expires_in:3600,user:{id}}:undefined);
  const response=await invoke(crm,{action:'login',method:'POST',origin:'https://localhost:3000',body:{email:'owner@example.com',password:'test-password'}});
  assert.equal(response.status,200);assert.deepEqual(response.body,{ok:true});
  assert.equal(response.headers['set-cookie'].length,2);
  for(const cookie of response.headers['set-cookie']) {assert.match(cookie,/HttpOnly/);assert.match(cookie,/SameSite=Strict/);assert.match(cookie,/Secure/);}
});
test('inactive users cannot log in',async()=>{
  upstream(url=>url.includes('grant_type=password')?{access_token:'test',user:{id}}:url.includes('crm_profiles')?[{id,active:false}]:undefined);
  const response=await invoke(crm,{action:'login',method:'POST',body:{email:'owner@example.com',password:'test'}});
  assert.equal(response.status,403);assert.equal(response.headers['set-cookie'],undefined);
});
test('self-registered users without a profile cannot read CRM data',async()=>{
  upstream(url=>url.includes('crm_profiles')?[]:undefined);
  const response=await invoke(crm,{action:'data'});assert.equal(response.status,403);assert.equal(calls.length,2);
});
test('expired access refreshes using server-only cookies',async()=>{
  upstream((url,options)=>{
    if(url.includes('/auth/v1/user')&&options.headers.Authorization==='Bearer expired') return Response.json({error:'expired'},{status:401});
    if(url.includes('grant_type=refresh_token')) return {access_token:'new-access',refresh_token:'new-refresh',expires_in:3600};
  });
  const response=await invoke(crm,{cookie:'feedback_access=expired; feedback_refresh=refresh'});
  assert.equal(response.status,200);assert.equal(response.body.user.role,'owner');assert.ok(response.headers['set-cookie']);
});
test('staff data requests do not query financial tables',async()=>{
  upstream(undefined,'staff');const response=await invoke(crm,{action:'data'});
  assert.equal(response.status,200);assert.deepEqual(response.body.data.docs,[]);assert.deepEqual(response.body.data.expenses,[]);
  assert.equal(calls.some(call=>/crm_(docs|expenses)\?/.test(call.url)),false);
  for(const call of calls) assert.equal(call.options.headers.apikey,'sb_publishable_test');
});
test('staff cannot save invoices even with forged API input',async()=>{
  upstream(undefined,'staff');const response=await invoke(crm,{action:'save',method:'POST',body:{table:'docs',values:{type:'Facture'}}});assert.equal(response.status,403);
});
test('unauthorized fields and invalid totals are rejected',()=>{
  assert.throws(()=>validate('clients',{name:'Client',role:'owner'}),/non autorisé/);
  assert.throws(()=>validate('clients',{ice:'123'}),/ice/);
  assert.throws(()=>validate('docs',{tax:101}),/tax/);
  assert.throws(()=>validate('expenses',{amount:-1}),/amount/);
  assert.throws(()=>validate('expenses',{amount:1.001}),/amount/);
  assert.throws(()=>validate('projects',{due:'2026-02-31'}),/due/);
  assert.throws(()=>validate('projects',{client_id:'not-a-uuid'}),/client_id/);
  assert.deepEqual(validate('clients',{name:' Client ',ice:'123456789012345',value:10.25}),{name:'Client',ice:'123456789012345',value:10.25});
});
test('save uses a conditional update and reports stale versions as a conflict',async()=>{
  upstream();
  const response=await invoke(crm,{action:'save',method:'POST',body:{table:'clients',id,version:'2026-12-24T10:00:00.123456+00:00',values:{name:'Updated'}}});
  assert.equal(response.status,409);
  const write=calls.at(-1);assert.equal(write.options.method,'PATCH');assert.match(write.url,/updated_at=eq\./);assert.match(write.url,/id=eq\./);
});
test('creating a contact returns the committed database record',async()=>{
  upstream((url,options)=>url.includes('crm_clients')&&options.method==='POST'?[{id,name:'New Client',updated_at:'2026-12-24T10:00:00Z'}]:undefined);
  const response=await invoke(crm,{action:'save',method:'POST',body:{table:'clients',values:{name:'New Client'}}});assert.equal(response.status,201);assert.equal(response.body.record.id,id);
});
test('backend failure never reports a successful save',async()=>{
  upstream((url,options)=>url.includes('crm_clients')&&options.method==='POST'?Response.json({message:'unavailable'},{status:500}):undefined);
  const response=await invoke(crm,{action:'save',method:'POST',body:{table:'clients',values:{name:'New Client'}}});assert.equal(response.status,503);assert.ok(response.body.error);assert.equal(response.body.record,undefined);
});
test('large datasets are paginated rather than silently truncated at 1000',async()=>{
  upstream(url=>url.includes('crm_clients')?(url.includes('offset=0')?Array.from({length:1000},(_,index)=>({id:`client-${index}`})):[{id:'client-1000'}]):undefined);
  const response=await invoke(crm,{action:'data'});assert.equal(response.status,200);assert.equal(response.body.data.clients.length,1001);
});
test('quote conversion calls the transactional RPC',async()=>{
  upstream(url=>url.includes('rpc/crm_convert_quote')?{id,type:'Facture'}:undefined);
  const response=await invoke(crm,{action:'convert',method:'POST',body:{id}});assert.equal(response.status,200);assert.equal(response.body.record.type,'Facture');
  assert.deepEqual(JSON.parse(calls.at(-1).options.body),{quote_id:id});
});
test('private downloads require a permitted file record and a short-lived signed URL',async()=>{
  upstream(url=>url.includes('crm_files')?[{path:`${id}/document.pdf`}]:url.includes('/object/sign/')?{signedURL:`/object/sign/feedback-crm/${id}/document.pdf?token=test`}:undefined);
  const response=await invoke(crm,{action:'download',method:'POST',body:{id}});assert.equal(response.status,200);assert.match(response.body.url,/^https:\/\/feedback-test\.supabase\.co\/storage\/v1\/object\/sign\//);
  assert.deepEqual(JSON.parse(calls.at(-1).options.body),{expiresIn:60});
});
test('file content must match its claimed type',async()=>{
  upstream();const response=await invoke(crm,{action:'upload',method:'POST',body:{name:'fake.pdf',mime:'application/pdf',content:Buffer.from('<html>fake</html>').toString('base64')}});assert.equal(response.status,400);assert.equal(calls.some(call=>call.url.includes('/storage/')),false);
});
test('website inquiries are inserted by a server-only privileged RPC',async()=>{
  upstream(url=>url.includes('crm_capture_lead')?null:undefined);
  const response=await invoke(leads,{method:'POST',cookie:'',body:{name:'New Lead',email:'lead@example.com',phone:'',message:'Please quote a project'}});
  assert.equal(response.status,201);const call=calls.at(-1);assert.equal(call.options.headers.apikey,'sb_secret_test');assert.equal(call.options.headers.Authorization,undefined);
  assert.match(JSON.parse(call.options.body).p_ip_hash,/^[0-9a-f]{64}$/);assert.equal(JSON.stringify(response.body).includes('secret'),false);
});
test('honeypot submissions are discarded without a database call',async()=>{
  upstream();const response=await invoke(leads,{method:'POST',body:{website:'spam'}});assert.equal(response.status,200);assert.equal(calls.length,0);
});
test('invalid inquiries cannot create leads',async()=>{
  upstream();const response=await invoke(leads,{method:'POST',body:{name:'Test',email:'bad',message:'Hello'}});assert.equal(response.status,400);assert.equal(calls.length,0);
});
test('persistent lead rate limits return a retryable error',async()=>{
  upstream(()=>Response.json({message:'CRM_RATE_LIMIT'},{status:400}));const response=await invoke(leads,{method:'POST',body:{name:'Lead',email:'lead@example.com',message:'Hello'}});assert.equal(response.status,429);
});
test('logout clears both cookies even when the auth service is unavailable',async()=>{
  upstream(()=>Response.json({message:'unavailable'},{status:503}));const response=await invoke(crm,{action:'logout',method:'POST',body:{}});assert.equal(response.status,200);for(const cookie of response.headers['set-cookie']) assert.match(cookie,/Max-Age=0/);
});
