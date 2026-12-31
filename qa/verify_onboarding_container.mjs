// No real identity or delivery; CI tests only password/MFA and a clean database.
import assert from 'node:assert/strict';
import http from 'node:http';
import {decodeTotpSecret,totpCode} from '../backend/postgres/admin-totp.mjs';
const {KINE_TEST_HOST:host,KINE_TEST_TRANSPORT:base,KINE_ADMIN_EMAIL:email,KINE_ADMIN_PASSWORD:password,KINE_ADMIN_TOTP_SECRET:secret}=process.env;
const origin='https://'+host;
// Emulate Railway's reverse-proxy Host header, which fetch normalizes.
const req=(method,path,body,cookie)=>new Promise((resolve,reject)=>{
 const q=http.request(base+path,{method,headers:{Host:host,'X-Forwarded-Proto':'https',Origin:origin,'Content-Type':'application/json','X-Kine-Request':'1',...(cookie?{Cookie:cookie}:{})}},res=>{
 const chunks=[];res.on('data',chunk=>chunks.push(chunk));res.on('end',()=>{const text=Buffer.concat(chunks).toString();const data=res.statusCode===204?null:res.headers['content-type']?.includes('application/json')?JSON.parse(text):text;resolve({status:res.statusCode,data,cookie:res.headers['set-cookie']?.[0]?.split(';')[0]})});
 });q.on('error',reject);q.end(body?JSON.stringify(body):undefined);
});
assert.equal((await req('GET','/api/health')).status,200);
const html=await req('GET','/');const script=html.data.match(/src="([^"]+\.js)"/)?.[1];assert.ok(script);assert.ok((await req('GET',script)).data.includes('Incorporación de profesionales'));
assert.equal((await req('POST','/api/auth/login',{email,password})).status,401);
let step=Math.floor(Date.now()/30000);
// At restart use a future acceptable step if the previous test consumed the current one.
if(process.env.KINE_AFTER_RESTART==='1')step++;
const sign=await req('POST','/api/auth/login',{email,password,otp:totpCode(decodeTotpSecret(secret),step)});
assert.equal(sign.status,200);assert.ok(sign.cookie);assert.equal(sign.data.user.role,'admin');
assert.equal((await req('GET','/api/professionals',null,sign.cookie)).data[0].id,'fixture-professional');
for(const path of ['/api/patients','/api/payments','/api/reports','/api/appointments'])assert.equal((await req('GET',path,null,sign.cookie)).status,403);
const target='/api/practice/fixture-professional';const practice=await req('GET',target,null,sign.cookie);assert.equal(practice.status,200);
if(process.env.KINE_AFTER_RESTART==='1'){assert.equal(practice.data.cases[0].stage,1);assert.equal(practice.data.cases[0].appointment_date,'2027-01-03');assert.equal(practice.data.cases[0].intake.name,'Paciente de prueba 001');}
else{
 assert.deepEqual(practice.data.cases,[]);
 assert.equal((await req('POST',target,{caseNo:1,action:'assign'},sign.cookie)).status,200);
 assert.equal((await req('POST',target,{caseNo:1,action:'book',appointmentDate:'2027-01-03',appointmentHour:10,revision:0,syntheticConfirmed:true,intake:{name:'Paciente de prueba 001',address:'Calle de prueba 123',rut:'00.000.001-0',insurance:'Fonasa',diagnosis:'Diagnóstico ficticio',reason:'Consulta ficticia',medications:'No informados'}},sign.cookie)).status,200);

}
assert.equal((await req('POST','/api/auth/logout',{},sign.cookie)).status,204);
console.log('Isolated container onboarding PASS; synthetic practice and clinical denial; no real patient created');
