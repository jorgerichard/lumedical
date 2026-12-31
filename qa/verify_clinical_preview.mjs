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
    const target=req.url.endsWith('fixture-pro'),key=target?'kinesiologo':role;
    if(req.method==='POST'){
     let raw='';for await(const part of req)raw+=part;
     const b=JSON.parse(raw),prior=records[key]?.[0],stage={assign:0,book:1,care:2,'edit-care':2,report:3,payment:4,confirm:5,intake:prior?.stage}[b.action];
     if(['assign','book','confirm'].includes(b.action)&&role!=='admin'){res.writeHead(403);return res.end('{}')}
     records[key]=[{case_no:b.caseNo,stage,appointment_date:stage?(b.appointmentDate||'2027-01-03'):null,appointment_hour:stage?(b.appointmentHour||10):null,revision:(prior?.revision??-1)+1,intake:b.intake??prior?.intake??null,evolution_note:b.evolutionNote??prior?.evolution_note??null}];
    }
    return res.end(JSON.stringify({cases:records[key]||[],professional:target?{id:'fixture-pro',firstName:'Profesional',lastName:'Ficticio'}:null}));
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
 const click=async label=>{const selector=`[...document.querySelectorAll('button,a')].find(x=>x.textContent.trim()===${JSON.stringify(label)}&&x.getBoundingClientRect().width>0&&!x.disabled)`;await wait(`Boolean(${selector})`);const ok=await evaluate(`(()=>{const el=${selector};if(!el)return false;el.click();return true})()`);assert.ok(ok,label)};
 const confirm=async()=>{await wait("document.querySelector('input[aria-label=\"Confirmo datos ficticios\"]')!==null");assert.ok(await evaluate(`(()=>{const el=document.querySelector('input[aria-label="Confirmo datos ficticios"]');el.click();return true})()`))};
 const fillNote=async value=>{await wait("document.querySelector('textarea[aria-label=\"Evolución de prueba\"]')!==null");assert.ok(await evaluate(`(()=>{const el=document.querySelector('textarea[aria-label="Evolución de prueba"]');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(el,${JSON.stringify(value)});el.dispatchEvent(new Event('input',{bubbles:true}));return true})()`))};
 const navigate=async path=>{await command('Page.navigate',{url:origin+path});await sleep(150)};
 const select=async(label,value)=>{assert.ok(await evaluate(`(()=>{const el=document.querySelector('select[aria-label="'+${JSON.stringify(label)}+'"]');if(!el)return false;el.value=${JSON.stringify(value)};el.dispatchEvent(new Event('change',{bubbles:true}));return true})()`),label)};
 for(const width of [320,390,430,768,1280]){
  await command('Emulation.setDeviceMetricsOverride',{width,height:800,deviceScaleFactor:1,mobile:width<=768});
  role='admin';records.kinesiologo=[];await navigate('/dashboard');
  await wait("document.querySelector('.onboarding-home-links a')!==null");
  assert.ok(await evaluate(`(()=>{const header=document.querySelector('.onboarding-home header').getBoundingClientRect(),links=[...document.querySelectorAll('.onboarding-home-links a')].map(x=>x.getBoundingClientRect());return header.bottom<=links[0].top&&links.every((r,i)=>i===0||links[i-1].bottom<=r.top)&&document.documentElement.scrollWidth<=innerWidth+1})()`),'home overlaps '+width);
  await click('Agregar paciente de prueba');
  await wait("document.querySelector('select[aria-label=\"Profesional a cargo\"]')?.options.length===2");
  await select('Profesional a cargo','fixture-pro');
  await wait("document.querySelector('select[aria-label=\"Nuevo paciente ficticio\"]')?.options.length===5");
  await click('Asignar paciente de prueba');await wait("document.body.innerText.includes('asignado correctamente')");
  await wait("document.body.innerText.includes('Estado del caso: Asignado · sin cita')");
  await click('Agendar ahora');await confirm();await click('Agendar cita de prueba');
  await wait("document.body.innerText.includes('Estado del caso: Pendiente')");
  assert.ok(await evaluate('document.documentElement.scrollWidth <= innerWidth+1'),'viewport overflow '+width);
  role='kinesiologo';await navigate('/clinical-preview');await wait("document.body.innerText.includes('Estado del caso: Pendiente')");
  assert.ok(await evaluate("document.body.innerText.includes('Agenda de solo lectura') && !document.body.innerText.includes('Agendar cita de prueba')"));
  await click('Ir a evolución');await fillNote('Evolución inicial ficticia');await confirm();await click('Registrar atención de prueba');await wait("document.body.innerText.includes('Estado del caso: Atención registrada')");
  await fillNote('Evolución ficticia revisada');await confirm();await click('Guardar cambios de evolución');await wait("document.querySelector('textarea[aria-label=\"Evolución de prueba\"]')?.value==='Evolución ficticia revisada'");await click('Ir a informes');await wait("document.body.innerText.includes('Evolución ficticia revisada')");await click('Cerrar informe de prueba');await wait("document.body.innerText.includes('Estado del caso: Informe de prueba cerrado')");await click('Ir a pagos');
  await click('Registrar pago de prueba');await wait("document.body.innerText.includes('Estado del caso: Pago de prueba registrado')");
  assert.ok(await evaluate("!document.body.innerText.includes('Confirmar pago de prueba')"));
  assert.ok(await evaluate('document.documentElement.scrollWidth <= innerWidth+1'),'flow overflow '+width);
  role='admin';await navigate('/clinical-preview?professional=fixture-pro&module=pagos');await wait("document.body.innerText.includes('Estado del caso: Pago de prueba registrado')");await click('Confirmar pago de prueba');await wait("document.body.innerText.includes('Estado del caso: Pago de prueba confirmado')");
  console.log('ADMIN assignment + read-only professional agenda at '+width+' px passed');
 }
 role='admin';await navigate('/professionals');await wait("document.body.innerText.includes('Ver perfil')");await click('Ver perfil');await wait("document.body.innerText.includes('Vista administrativa')");await click('Ver aplicación de prueba del profesional');await wait("document.body.innerText.includes('Vista administrativa del profesional a cargo')");await wait("document.body.innerText.includes('Estado del caso: Pago de prueba confirmado')");
 role=null;await navigate('/clinical-preview');await wait("location.pathname==='/login' && document.body.innerText.includes('Iniciar Sesión')");
 assert.ok(apiCalls.every(p=>['/api/auth/profile','/api/practice','/api/practice/fixture-pro','/api/professionals'].includes(p)));
 console.log('Professional role, anonymous denial, only synthetic practice API requests passed');
}finally{ws?.close();browser?.kill();fixture.close();await sleep(400);await rm(dir,{recursive:true,force:true}).catch(()=>{})}
