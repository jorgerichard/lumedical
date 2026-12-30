import assert from 'node:assert/strict';
const publicHost=process.env.DEMO_TEST_HOST??'kine-mobile-test.up.railway.app';
const origin='https://'+publicHost,transport=process.env.DEMO_TEST_TRANSPORT??origin;
const proxy=transport===origin?{}:{Host:publicHost,'X-Forwarded-Proto':'https'};
const headers={...proxy,Origin:origin,'Content-Type':'application/json','X-Kine-Request':'1'};
const req=async(method,path,body,cookie,extra={})=>fetch(transport+path,{method,headers:{...headers,...(cookie?{Cookie:cookie}:{}),...extra},body:body===undefined?undefined:JSON.stringify(body),redirect:'manual'});
const login=async(email,password)=>{const x=await req('POST','/api/auth/login',{email,password});assert.equal(x.status,200);assert.match(x.headers.get('set-cookie'),/HttpOnly.*Secure/);return x.headers.get('set-cookie').split(';')[0]};
const a=await login('admin-demo@example.invalid',process.env.DEMO_ADMIN_PASSWORD),c=await login('kine-demo@example.invalid',process.env.DEMO_CLINICIAN_PASSWORD);
const pg=await req('GET','/api/patients',undefined,a);assert.equal(pg.status,200);assert.equal((await pg.json()).length,2);
assert.equal((await req('GET','/api/patients')).status,401);
assert.equal((await req('POST','/api/patients',{rut:'12345678-5',firstName:'QA',lastName:'Fiction',phone:'123456789',birthDate:'1990-01-01'},a)).status,400);
assert.equal((await req('POST','/api/patients',{},a,{Origin:'https://untrusted.example.invalid'})).status,403);
const r=await (await req('GET','/api/reports',undefined,c)).json();assert.equal(r.length,1);const p=await req('GET','/api/reports/'+r[0].id+'/pdf',undefined,c);assert.equal(p.status,200);assert.equal(Buffer.from(await p.arrayBuffer()).subarray(0,4).toString(),'%PDF');
const html=await req('GET','/login');assert.equal(html.status,200);assert.match(html.headers.get('strict-transport-security'),/max-age=/);assert.equal(html.headers.get('cache-control'),'no-store');
if(transport!==origin){assert.equal((await req('GET','/login',undefined,undefined,{'X-Forwarded-Proto':'http'})).status,421);assert.equal((await req('GET','/login',undefined,undefined,{Host:'evil.example.invalid'})).status,421)}
console.log('MOBILE DEMO PASS: protected API, synthetic-only identities, secure cookies, domain/origin checks, PDF.');
