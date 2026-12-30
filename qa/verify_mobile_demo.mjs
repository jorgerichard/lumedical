import assert from 'node:assert/strict';
import http from 'node:http';
const publicHost=process.env.DEMO_TEST_HOST??'kine-mobile-test.up.railway.app';
const origin='https://'+publicHost,transport=process.env.DEMO_TEST_TRANSPORT??origin;
const proxy=transport===origin?{}:{Host:publicHost,'X-Forwarded-Proto':'https'};
const headers={...proxy,Origin:origin,'Content-Type':'application/json','X-Kine-Request':'1'};
const req=async(method,path,body,cookie,extra={})=>{
 const h={...headers,...(cookie?{Cookie:cookie}:{}),...extra},data=body===undefined?undefined:JSON.stringify(body);
 if(transport===origin)return fetch(transport+path,{method,headers:h,body:data,redirect:'manual'});
 // Node fetch normalizes Host for loopback URLs; use http.request to emulate a reverse proxy's original Host header.
 return new Promise((resolve,reject)=>{const q=http.request(transport+path,{method,headers:h},res=>{const chunks=[];res.on('data',chunk=>chunks.push(chunk));res.on('end',()=>{const b=Buffer.concat(chunks);resolve({status:res.statusCode,headers:{get:key=>{const v=res.headers[key.toLowerCase()];return Array.isArray(v)?v[0]:v??null}},json:async()=>JSON.parse(b),arrayBuffer:async()=>b})})});q.on('error',reject);q.end(data)});
};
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
