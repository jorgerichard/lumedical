import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {createInvitationMailer} from '../invitation-email.mjs';
const token=randomBytes(32).toString('base64url');
const pilotEmail='pilot@example.com';
const origin='https://kine-test.up.railway.app';
function setup(fetchImpl){return createInvitationMailer({mode:'resend-pilot',origin,apiKey:'fixture-not-real',pilotEmail,fetchImpl})}
test('manual by default, no network or real identity permitted',async()=>{
 const m=createInvitationMailer({fetchImpl:()=>{throw Error('must not call')}});
 assert.equal(m.allowsRecipient(pilotEmail),false);
 assert.deepEqual(await m.send({email:pilotEmail,token}),{delivery:'manual'});
});
test('pilot is restricted, missing keys or non-HTTPS origin fail closed',async()=>{
 for(const config of [{mode:'resend-pilot',origin,pilotEmail},{mode:'resend-pilot',origin:'http://unsafe',pilotEmail,apiKey:'test'},{mode:'resend-pilot',origin,apiKey:'test',pilotEmail:'fake@example.invalid'}])assert.throws(()=>createInvitationMailer(config));
 let n=0;const m=setup(()=>{n++;throw Error('should not call')});
 assert.equal(m.allowsRecipient(pilotEmail),true);
 assert.equal(m.allowsRecipient('other@example.com'),false);
 assert.deepEqual(await m.send({email:'other@example.com',token}),{delivery:'manual'});
 assert.deepEqual(await m.send({email:pilotEmail,token:'invalid'}),{delivery:'failed'});assert.equal(n,0);
});
test('provider HTTPS payload contains only activation URL and exact recipient, with idempotency',async()=>{
 const captured=[];const m=setup(async(url,opts)=>{captured.push({url,opts});return new Response(JSON.stringify({id:'provider-fixture'}),{status:200})});
 assert.deepEqual(await m.send({email:pilotEmail,token}),{delivery:'accepted'});
 assert.deepEqual(await m.send({email:pilotEmail,token}),{delivery:'accepted'});
 const {url,opts}=captured[0],data=JSON.parse(opts.body);
 assert.equal(url,'https://api.resend.com/emails');assert.equal(opts.redirect,'error');assert.equal(opts.method,'POST');
 assert.equal(opts.headers.Authorization,'Bearer fixture-not-real');
 assert.equal(opts.headers['Idempotency-Key'],captured[1].opts.headers['Idempotency-Key']);assert.ok(!opts.headers['Idempotency-Key'].includes(token));
 assert.deepEqual(data.to,[pilotEmail]);assert.equal(data.from,'Kine Total <invitaciones@avisos.kine-total.cl>');
 assert.ok(data.text.includes(origin+'/register#invitation='+token));assert.ok(data.html.includes(origin+'/register#invitation='+token));
 assert.equal(data.attachments,undefined);
});
test('quota/rejection and ambiguous response never claim delivery or retry',async()=>{
 for(const [f,expected] of [[()=>new Response('',{status:429}),'failed'],[()=>new Response('',{status:403}),'failed'],[()=>new Response('',{status:500}),'uncertain'],[()=>new Response('{}',{status:200}),'uncertain'],[()=>{throw Error('timeout')},'uncertain']]){
  let n=0;const m=setup(async()=>{n++;return f()});assert.deepEqual(await m.send({email:pilotEmail,token}),{delivery:expected});assert.equal(n,1);
 }
});
