import https from 'node:https';
import { readFileSync, createReadStream, realpathSync, statSync } from 'node:fs';
import { resolve, extname, sep } from 'node:path';
import { openDb, createServer } from './server.mjs';
const root=realpathSync(process.env.FRONTEND_BUILD_DIR??'build');
const port=Number(process.env.HTTPS_PORT??8443);
const origin='https://127.0.0.1:'+port;
const db=await openDb(undefined,{migrate:false});
const api=createServer({db,origin,secureCookies:true});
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
const tls={key:readFileSync(process.env.TLS_KEY_FILE),cert:readFileSync(process.env.TLS_CERT_FILE),minVersion:'TLSv1.2'};
const server=https.createServer(tls,(req,res)=>{
 for(const [k,v] of Object.entries(security))res.setHeader(k,v);
 if(req.headers.host!=='127.0.0.1:'+port)return end(res,421);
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
server.listen(port,'127.0.0.1',()=>console.log('Kine Total HTTPS laboratory ready'));
process.on('SIGTERM',()=>server.close(()=>db.end()));
