import http from 'node:http';
import { readFileSync, createReadStream, realpathSync, statSync } from 'node:fs';
import { resolve, extname, sep } from 'node:path';
import { openDb, createServer } from './server.mjs';
import {prepareAdminSetup} from './admin-setup.mjs';
import {createInvitationMailer} from './invitation-email.mjs';
const root=realpathSync(process.env.FRONTEND_BUILD_DIR??'build');
const port=Number(process.env.PORT??8080);
const host=process.env.RAILWAY_PUBLIC_DOMAIN;
if(!/^[a-z0-9-]+\.up\.railway\.app$/.test(host??''))throw Error('Mobile demo requires the assigned Railway domain');
const origin='https://'+host;
const onboarding=process.env.KINE_ONBOARDING==='1';
if(onboarding!== (process.env.KINE_IMAGE_MODE==='onboarding'))throw Error('Build/runtime mode mismatch');
if(onboarding&&new URL(process.env.DATABASE_URL).pathname!=='/kine_onboarding')throw Error('Onboarding database must be separate');
const db=await openDb(undefined,{migrate:false});
if(onboarding&&(await db.query('SELECT version FROM schema_versions WHERE version IN (6,7,8,9)')).rowCount!==4)throw Error('Onboarding schema missing');
let invitationMailer;
if(onboarding){if(process.env.KINE_INVITE_EMAIL_MODE!=='resend-professional')throw Error('Explicit professional mail mode required');invitationMailer=createInvitationMailer({origin,mode:'resend-professional',apiKey:process.env.KINE_RESEND_API_KEY});}else{if(process.env.KINE_INVITE_EMAIL_MODE==='resend-professional')throw Error('Cannot enable general sending in demo');try{invitationMailer=createInvitationMailer({origin,mode:process.env.KINE_INVITE_EMAIL_MODE??'manual',apiKey:process.env.KINE_RESEND_API_KEY,pilotEmail:process.env.KINE_INVITE_PILOT_EMAIL});}
catch{console.error('Correo piloto no configurado; invitaciones manuales disponibles');invitationMailer=createInvitationMailer({mode:'manual'});}}
const adminSetupEnabled=onboarding&&process.env.KINE_ADMIN_SETUP_MODE==='email';
if(adminSetupEnabled){const state=await prepareAdminSetup({db,email:process.env.KINE_ADMIN_EMAIL,origin,apiKey:process.env.KINE_RESEND_API_KEY,generation:process.env.KINE_ADMIN_SETUP_GENERATION??'initial'});console.log('Admin setup mail: '+state);}
const api=createServer({db,origin,secureCookies:true,syntheticOnly:!onboarding,onboarding,adminSetupEnabled,adminTotpSecret:process.env.KINE_ADMIN_TOTP_SECRET,invitationMailer});
const request=api.listeners('request')[0];
const formats={'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.ico':'image/x-icon','.webp':'image/webp','.woff2':'font/woff2'};
const end=(res,status)=>{res.writeHead(status);res.end()};
const security={
 'Strict-Transport-Security':'max-age=31536000',
 'X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer',
 'Permissions-Policy':'camera=(), microphone=(), geolocation=()',
 'Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'",
 'Cache-Control':'no-store'
};
const server=http.createServer((req,res)=>{
 for(const [k,v] of Object.entries(security))res.setHeader(k,v);
 if(req.method==='GET'&&req.url==='/api/health'&&req.headers.host==='healthcheck.railway.app')return request(req,res);
 if(req.headers.host!==host||req.headers['x-forwarded-proto']!=='https')return end(res,421);
 let path;
 try{path=decodeURIComponent(new URL(req.url,origin).pathname)}catch{return end(res,400)}
 if(path==='/api'||path.startsWith('/api/'))return request(req,res);
 if(!['GET','HEAD'].includes(req.method))return end(res,405);
 if(path.includes('\0')||path.includes('\\'))return end(res,400);
 let target=resolve(root,'.'+path);
 if(!target.startsWith(root+sep)&&target!==root)return end(res,404);
 try{
  if(!statSync(target).isFile())throw Error('not file');
 }catch{
  if(extname(path))return end(res,404);
  target=resolve(root,'index.html');
 }
 try{target=realpathSync(target);if(!target.startsWith(root+sep))return end(res,404);const stat=statSync(target),type=formats[extname(target)];if(!type||!stat.isFile())return end(res,404);res.writeHead(200,{'Content-Type':type,'Content-Length':stat.size});if(req.method==='HEAD')return res.end();const stream=createReadStream(target);stream.on('error',()=>res.destroy());stream.pipe(res)}catch{return end(res,404)}
});
server.on('clientError',(_err,socket)=>socket.destroy());
server.listen(port,'0.0.0.0',()=>console.log('Kine Total synthetic mobile demo ready (TLS at Railway edge)'));
process.on('SIGTERM',()=>server.close(()=>db.end()));
