import {openDb,createServer} from './server.mjs';
const db=await openDb(undefined,{migrate:false});
const server=createServer({db,origin:'https://127.0.0.1:8443',secureCookies:true,syntheticOnly:true});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
process.env.DEMO_ORIGIN='https://127.0.0.1:8443';
process.env.DEMO_INTERNAL_URL='http://127.0.0.1:'+server.address().port;
try{await import('../../qa/seed_private_demo.mjs')}finally{await new Promise(r=>server.close(r));await db.end()}
