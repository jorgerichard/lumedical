// Local browser UI smoke. Authentication responses are synthetic fixtures.
import {createServer} from 'node:http';
import {readFile,stat,mkdtemp,rm} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import assert from 'node:assert/strict';
const base=resolve('build'),sleep=ms=>new Promise(r=>setTimeout(r,ms));
let role='admin',apiCalls=[],records={};
const fixture=createServer(async(req,res)=>{
 if(req.url.startsWith('/api/')){
   apiCalls.push(req.url);
   res.setHeader('content-type','application/json');
   if(req.url==='/api/auth/profile'){
    if(!role){res.writeHead(401);return res.end('{}')}
    return res.end(JSON.stringify({user:{id:role,firstName:'QA',lastName:'Ficticio',role,email:role+'@example.invalid'}}));
   }
   if(req.url==='/api/professionals')return res.end(JSON.stringify(role==='admin'?[{id:'fixture-pro',userId:'fixture-user',firstName:'Profesional',lastName:'Ficticio',rut:'88000100-1',correo:'fixture@example.invalid',role:'kinesiologo',accountStatus:'active'}]:[]));
   if(req.url==='/api/practice'||req.url==='/api/practice/fixture-pro'){
    if(!role){res.writeHead(401);return res.end('{}')}
    if(req.method==='POST'){
     let raw='';for await(const part of req)raw+=part;
     const b=JSON.parse(raw),stage={book:1,care:2,report:3,payment:4,confirm:5}[b.action];
     records[role]=[{case_no:b.caseNo,stage,appointment_date:b.appointmentDate||'2027-01-03',appointment_hour:b.appointmentHour||10}];
    }
    return res.end(JSON.stringify({cases:records[req.url.endsWith('fixture-pro')?'kinesiologo':role]||[]}));
   }
   res.writeHead(403);return res.end('{}');
 }
 try{
  let path=resolve(base,'.'+new URL(req.url,'http://localhost').pathname);
  if(!path.startsWith(base+'/'))path=join(base,'index.html');
  if(!(await stat(path).catch(()=>null))?.isFile())path=join(base,'index.html');
  res.setHeader('content-type',path.endsWith('.js')?'text/javascript':path.endsWith('.css')?'text/css':'text/html');
  res.end(await readFile(path));
 }catch{res.writeHead(500);res.end()}
});
await new Promise(r=>fixture.listen(0,'127.0.0.1',r));
const origin='http://127.0.0.1:'+fixture.address().port,dir=await mkdtemp(join(tmpdir(),'kine-preview-'));
let browser,ws;
try{
 browser=spawn(process.env.CHROME_BIN||'chromium',['--headless','--no-sandbox','--disable-dev-shm-usage','--remote-debugging-port=0','--user-data-dir='+dir,'about:blank'],{stdio:'ignore'});
 let port;
 for(let i=0;i<80&&!port;i++){port=(await readFile(join(dir,'DevToolsActivePort'),'utf8').catch(()=>'' )).split('\n')[0];if(!port)await sleep(100)}
 assert.ok(port,'chromium debugging port');
 const list=await fetch('http://127.0.0.1:'+port+'/json/list').then(r=>r.json());
 ws=new WebSocket(list.find(x=>x.type==='page').webSocketDebuggerUrl);
 await new Promise((r,j)=>{ws.addEventListener('open',r,{once:true});ws.addEventListener('error',j,{once:true})});
 let seq=0;const callbacks=new Map();
 ws.addEventListener('message',e=>{const d=JSON.parse(e.data);if(d.id&&callbacks.has(d.id)){callbacks.get(d.id)(d);callbacks.delete(d.id)}});
 const command=(method,params={})=>new Promise((r,j)=>{const id=++seq;callbacks.set(id,d=>d.error?j(Error(d.error.message)):r(d.result));ws.send(JSON.stringify({id,method,params}))});
 const evaluate=async expression=>(await command('Runtime.evaluate',{expression,returnByValue:true})).result.value;
 const wait=async expression=>{for(let i=0;i<80;i++){if(await evaluate(expression))return;await sleep(100)}throw Error('Timeout: '+expression)};
 const click=async label=>{const ok=await evaluate(`(()=>{const el=[...document.querySelectorAll('button,a')].find(x=>x.textContent.trim()===${JSON.stringify(label)}&&x.getBoundingClientRect().width>0);if(!el)return false;el.click();return true})()`);assert.ok(ok,label)};
 const navigate=async path=>{await command('Page.navigate',{url:origin+path});await sleep(150)};
 for(const width of [320,390,430,768,1280]){
  await command('Emulation.setDeviceMetricsOverride',{width,height:800,deviceScaleFactor:1,mobile:width<=768});
  role='admin';records.admin=[];await navigate('/dashboard');
  await wait("document.body.innerText.includes('Ir a mi aplicación (prueba)')");
  await click('Ir a mi aplicación (prueba)');
  await wait("document.body.innerText.includes('Paciente de prueba 001')");
  assert.ok(await evaluate('document.documentElement.scrollWidth <= innerWidth+1'),'viewport overflow '+width);
  await click('Agendar cita de prueba');await wait("document.body.innerText.includes('Estado del caso: Pendiente')");await click('Ir a evolución');await click('Registrar atención de prueba');await wait("document.body.innerText.includes('Estado del caso: Atención registrada')");
  await click('Ir a informes');await click('Cerrar informe de prueba');await wait("document.body.innerText.includes('Estado del caso: Informe de prueba cerrado')");await click('Ir a pagos');
  await click('Registrar pago de prueba');await wait("document.body.innerText.includes('Estado del caso: Pago de prueba registrado')");await click('Confirmar pago de prueba');
  await wait("document.body.innerText.includes('Pago de prueba confirmado')");
  assert.ok(await evaluate('document.documentElement.scrollWidth <= innerWidth+1'),'flow overflow '+width);
  await click('Volver a administración');
  await wait("document.body.innerText.includes('Gestionar profesionales e invitaciones')");
  console.log('ADMIN: viewport '+width+' px passed');
 }
 role='kinesiologo';await navigate('/clinical-preview');await wait("document.body.innerText.includes('Paciente de prueba 001')");
 await wait("document.body.innerText.includes('Sin cita')");
 await click('Agendar cita de prueba');await wait("document.body.innerText.includes('Estado del caso: Pendiente')");await click('Ir a evolución');await click('Registrar atención de prueba');await wait("document.body.innerText.includes('Estado del caso: Atención registrada')");await click('Ir a informes');await click('Cerrar informe de prueba');await wait("document.body.innerText.includes('Estado del caso: Informe de prueba cerrado')");await click('Ir a pagos');await click('Registrar pago de prueba');
 await wait("document.body.innerText.includes('Estado del caso: Pago de prueba registrado')");assert.ok(await evaluate("!document.body.innerText.includes('Confirmar pago de prueba')"));
 await navigate('/clinical-preview?module=pagos');await wait("document.body.innerText.includes('Estado del caso: Pago de prueba registrado')");
 role='admin';await navigate('/professionals');await wait("document.body.innerText.includes('Ver perfil')");await click('Ver perfil');await wait("document.body.innerText.includes('Vista administrativa')");await click('Ver aplicación de prueba del profesional');await wait("document.body.innerText.includes('Vista del profesional seleccionado')");await wait("document.body.innerText.includes('Estado del caso: Pago de prueba registrado')");
 role=null;await navigate('/clinical-preview');await wait("location.pathname==='/login' && document.body.innerText.includes('Iniciar Sesión')");
 assert.ok(apiCalls.every(p=>['/api/auth/profile','/api/practice','/api/practice/fixture-pro','/api/professionals'].includes(p)));
 console.log('Professional role, anonymous denial, only synthetic practice API requests passed');
}finally{ws?.close();browser?.kill();fixture.close();await sleep(400);await rm(dir,{recursive:true,force:true}).catch(()=>{})}
