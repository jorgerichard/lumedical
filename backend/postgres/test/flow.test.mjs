import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import { createServer,createUser,openDb } from '../server.mjs';
const password=()=>randomBytes(24).toString('base64url');
const validRut=n=>{const x=String(n);let sum=0,m=2;for(let i=x.length-1;i>=0;i--){sum+=Number(x[i])*m;m=m===7?2:m+1}const dv=11-sum%11;return x+'-'+(dv===11?'0':dv===10?'K':dv)};
test('Flujo clínico persistente sobre DB relacional real',async t=>{
 const dbUrl=process.env.TEST_DATABASE_URL;
 assert.ok(dbUrl&&new URL(dbUrl).pathname==='/kine_lab','Test requieren base aislada kine_lab');
 let db=await openDb(dbUrl),server,base;
 assert.equal((await db.query('SELECT count(*)::int n FROM users')).rows[0].n,0,'Base de prueba no vacía');
 const adminPassword=password(),clinPassword=password(),otherPassword=password();
 const adminEmail='admin@example.invalid';
 await createUser(db,{firstName:'QA',lastName:'Admin',email:adminEmail,password:adminPassword});
 async function start(options={}){server=createServer({db,secureCookies:false,allowLegacyFixtures:true,...options});await new Promise(r=>server.listen(0,'127.0.0.1',r));base='http://127.0.0.1:'+server.address().port+'/api'}
 async function stop(){await new Promise(r=>server.close(r))}
 async function req(method,path,session=null,body,origin='http://127.0.0.1:3000',csrf=true){const headers={'Content-Type':'application/json',Origin:origin};if(csrf)headers['X-Kine-Request']='1';if(session)headers.Cookie=session;const r=await fetch(base+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body)});return {status:r.status,data:r.status===204?null:await r.json(),cookie:r.headers.get('set-cookie')}}
 async function expect(method,path,status,token,body){const r=await req(method,path,token,body);assert.equal(r.status,status,JSON.stringify({method,path,response:r.data}));if(path==='/auth/login'&&status===200){assert.equal(r.data.token,undefined);assert.match(r.cookie,/HttpOnly/);assert.match(r.cookie,/SameSite=Strict/);return {...r.data,session:r.cookie.split(';')[0]}}return r.data}
 await start();t.after(async()=>{if(server.listening)await stop();await db.end()});
 let a,prof,other,patient,patient2,clin,otherToken,appointment,evolution,payment;
 const professional=(n,email)=>({rut:validRut(n),firstName:'QA',lastName:'Profesional',correo:email,role:'kinesiologo'});
 const pat=n=>({rut:validRut(n),firstName:'QA',lastName:'Paciente',birthDate:'1990-01-01',phone:'000000000',state:'Puente Alto'});
 await t.test('salud y acceso anónimo protegido',async()=>{await expect('GET','/health',200);await expect('GET','/patients',401)});
 await t.test('registro público y suplantación rechazados',async()=>{await expect('POST','/auth/register',403,null,{role:'admin'});await expect('POST','/auth/login',401,null,{email:adminEmail,password:'incorrecta'})});
 await t.test('login y perfil real desde BD',async()=>{a=(await expect('POST','/auth/login',200,null,{email:adminEmail,password:adminPassword})).session;const p=await expect('GET','/auth/profile',200,a);assert.equal(p.user.role,'admin');assert.equal(p.user.passwordHash,undefined)});
 await t.test('Cookie manipulada, CSRF y origen no autorizado',async()=>{await expect('GET','/patients',401,a.slice(0,-3)+'xxx');assert.equal((await req('GET','/patients',a,undefined,'https://untrusted.example.invalid')).status,403);assert.equal((await req('POST','/patients',a,pat(99000007),'http://127.0.0.1:3000',false)).status,403)});
 await t.test('profesionales y cuentas individuales',async()=>{prof=await expect('POST','/professionals',201,a,professional(99000001,'clin@example.invalid'));other=await expect('POST','/professionals',201,a,professional(99000002,'other@example.invalid'));await expect('POST','/professionals/'+prof.id+'/account',201,a,{password:clinPassword});await expect('POST','/professionals/'+other.id+'/account',201,a,{password:otherPassword});clin=(await expect('POST','/auth/login',200,null,{email:'clin@example.invalid',password:clinPassword})).session;otherToken=(await expect('POST','/auth/login',200,null,{email:'other@example.invalid',password:otherPassword})).session});
 await t.test('creación paciente, RUT único e inválido',async()=>{patient=await expect('POST','/patients',201,a,pat(99000003));patient2=await expect('POST','/patients',201,a,pat(99000004));await expect('POST','/patients',409,a,pat(99000003));await expect('POST','/patients',400,a,{...pat(99000005),rut:'abc'});await expect('POST','/patients',403,clin,pat(99000005))});
 await t.test('asignación única y visibilidad individual',async()=>{await expect('POST','/patient-professional/assign',201,a,{patientId:patient.id,professionalId:prof.id});await expect('POST','/patient-professional/assign',409,a,{patientId:patient.id,professionalId:prof.id});await expect('POST','/patient-professional/assign',201,a,{patientId:patient2.id,professionalId:other.id});const c=await expect('GET','/patients',200,clin);assert.deepEqual(c.map(x=>x.id),[patient.id]);const o=await expect('GET','/patients',200,otherToken);assert.deepEqual(o.map(x=>x.id),[patient2.id]);await expect('GET','/patient-professional/professional/'+other.id+'/patients',403,clin)});
 await t.test('cita clínica y colisión de horario',async()=>{const payload={patientId:patient.id,professionalId:prof.id,appointmentDate:'2027-02-03',appointmentTime:'10:00',reason:'QA',status:'scheduled'};appointment=await expect('POST','/appointments',201,clin,payload);await expect('POST','/appointments',409,clin,payload);await expect('POST','/appointments',404,otherToken,payload);await expect('POST','/appointments',400,clin,{...payload,appointmentDate:'2027-02-30'});await expect('POST','/appointments',403,clin,{...payload,professionalId:other.id});assert.equal((await expect('GET','/appointments',200,otherToken)).length,0)});
 await t.test('evolución clínica propia, no visible a terceros',async()=>{evolution=await expect('POST','/evolutions',201,clin,{patientId:patient.id,professionalId:prof.id,evolutionDate:'2027-02-03',notes:'Evolución ficticia',status:'active'});assert.equal((await expect('GET','/evolutions',200,otherToken)).length,0);await expect('PUT','/evolutions/'+evolution.id,404,otherToken,{notes:'Cambio ajeno'});await expect('DELETE','/evolutions/'+evolution.id,409,clin)});
 await t.test('pago CLP exacto, restricciones de rol y registro final',async()=>{const payload={patientId:patient.id,professionalId:prof.id,amount:'30000',paymentMethod:'transfer',status:'pending'};await expect('POST','/payments',403,clin,payload);await expect('POST','/payments',400,a,{...payload,amount:'1.5'});payment=await expect('POST','/payments',201,a,payload);assert.equal(payment.amount,30000);payment=await expect('PUT','/payments/'+payment.id,200,a,{status:'paid'});await expect('PUT','/payments/'+payment.id,409,a,{amount:1});await expect('DELETE','/payments/'+payment.id,409,a);assert.equal((await expect('GET','/payments',200,otherToken)).length,0)});
 await t.test('cierre de cita y trazabilidad no destructiva',async()=>{await expect('DELETE','/patients/'+patient.id,409,a);await expect('PUT','/appointments/'+appointment.id,409,clin,{status:'completed'});await expect('POST','/appointments/'+appointment.id+'/care',201,clin,{notes:'Evolución vinculada QA',treatmentPerformed:'Tratamiento ficticio',followupPlan:'Seguimiento ficticio'});await expect('PUT','/appointments/'+appointment.id,409,clin,{status:'scheduled'});await expect('DELETE','/appointments/'+appointment.id,409,a);assert.ok((await db.query('SELECT count(*)::int n FROM audit_events')).rows[0].n>=9)});
 await t.test('invitación individual, rotación, consumo único y sin secretos en listado',async()=>{
 const p=await expect('POST','/professionals',201,a,professional(99000008,'invite@example.invalid'));
 await expect('POST','/professionals/'+p.id+'/invitation',403,clin,{});
 const first=await expect('POST','/professionals/'+p.id+'/invitation',201,a,{});
 const second=await expect('POST','/professionals/'+p.id+'/invitation',201,a,{});
 const listing=(await expect('GET','/professionals',200,a)).find(x=>x.id===p.id);
 assert.equal(listing.accountStatus,'invited');assert.equal(listing.invitehash,undefined);assert.equal(listing.inviteHash,undefined);
 const pw=password();await expect('POST','/auth/accept-invitation',400,null,{token:first.token,password:pw});
 const results=await Promise.all([req('POST','/auth/accept-invitation',null,{token:second.token,password:pw,role:'admin'}),req('POST','/auth/accept-invitation',null,{token:second.token,password:pw})]);assert.deepEqual(results.map(x=>x.status).sort(),[201,400]);
 const signed=await expect('POST','/auth/login',200,null,{email:'invite@example.invalid',password:pw});assert.equal(signed.user.role,'kinesiologo');
 assert.equal((await expect('GET','/professionals',200,a)).find(x=>x.id===p.id).accountStatus,'active');
 await expect('POST','/professionals/'+p.id+'/invitation',409,a,{});
 });
 let report;
 await t.test('informes: autor asignado, fechas, aislamiento, cierre concurrente y auditoría',async()=>{
 const b={patientId:patient.id,reportName:'QA informe',reportType:'evolution',startDate:'2027-02-03',endDate:'2027-02-05',description:'Texto clínico ficticio'};
 await expect('POST','/reports',403,a,b);await expect('POST','/reports',404,otherToken,b);await expect('POST','/reports',400,clin,{...b,endDate:'2027-02-01'});
 report=await expect('POST','/reports',201,clin,b);await expect('GET','/reports/'+report.id+'/pdf',409,clin);assert.equal(report.status,'draft');assert.equal(report.professionalId,prof.id);
 assert.equal((await expect('GET','/reports',200,otherToken)).length,0);await expect('PUT','/reports/'+report.id,404,otherToken,{description:'No autorizado'});
 await expect('PUT','/reports/'+report.id,403,a,{status:'final'});await expect('PUT','/reports/'+report.id,200,clin,{description:'Revisión ficticia'});
 const results=await Promise.all([req('PUT','/reports/'+report.id,clin,{status:'final'}),req('PUT','/reports/'+report.id,clin,{status:'final'})]);assert.deepEqual(results.map(x=>x.status).sort(),[200,409]);
 await expect('PUT','/reports/'+report.id,409,clin,{description:'Cambio'});await expect('DELETE','/reports/'+report.id,409,clin);
 assert.equal((await expect('GET','/reports',200,a))[0].status,'final');assert.ok((await db.query("SELECT count(*)::int n FROM audit_events WHERE entitytype='report' AND action='finalize'")).rows[0].n===1);
 });
 await t.test('reinicio y conservación de datos y relaciones',async()=>{await stop();await db.end();db=await openDb(dbUrl);await start();const rows=await expect('GET','/patients',200,a);assert.equal(rows.length,2);assert.equal((await expect('GET','/appointments',200,clin))[0].status,'completed');assert.ok((await expect('GET','/evolutions',200,clin)).some(x=>x.id===evolution.id));assert.equal((await expect('GET','/appointments/'+appointment.id+'/care',200,clin)).clinical.appointmentId,appointment.id);assert.equal((await expect('GET','/payments',200,a))[0].amount,30000);assert.equal((await expect('GET','/reports',200,clin))[0].status,'final');assert.equal((await db.query('SELECT count(*)::int n FROM appointments a LEFT JOIN assignments x ON x.patientid=a.patientid AND x.professionalid=a.professionalid WHERE x.patientid IS NULL')).rows[0].n,0)});
 await t.test('concurrencia: un RUT, una cita y un pago final',async()=>{
 const [c1,c2]=await Promise.all([req('POST','/patients',a,pat(99000006)),req('POST','/patients',a,pat(99000006))]);assert.deepEqual([c1.status,c2.status].sort(),[201,409]);
 const b={patientId:patient.id,professionalId:prof.id,appointmentDate:'2027-02-03',appointmentTime:'11:00',reason:'QA',status:'scheduled'};
 const pair=await Promise.all([req('POST','/appointments',clin,b),req('POST','/appointments',clin,b)]);assert.deepEqual(pair.map(x=>x.status).sort(),[201,409]);
 const pending=await expect('POST','/payments',201,a,{patientId:patient.id,professionalId:prof.id,amount:34900,paymentMethod:'cash',status:'pending'});
 const pay=await Promise.all([req('PUT','/payments/'+pending.id,a,{status:'paid'}),req('PUT','/payments/'+pending.id,a,{status:'paid'})]);assert.deepEqual(pay.map(x=>x.status).sort(),[200,409]);
 });
 await t.test('agenda: solapamientos de paciente y profesional, duración y reprogramación',async()=>{
 const make=(pid,prid,time,durationMinutes=60)=>({patientId:pid,professionalId:prid,appointmentDate:'2027-02-04',appointmentTime:time,durationMinutes,reason:'Agenda QA'});
 await expect('POST','/appointments',400,a,{...make(patient.id,prof.id,'23:30'),durationMinutes:60});
 await expect('POST','/appointments',400,a,{...make(patient.id,prof.id,'10:00'),status:'completed'});
 const slot=await expect('POST','/appointments',201,a,make(patient.id,prof.id,'10:00',90));
 await expect('POST','/appointments',409,a,make(patient2.id,prof.id,'11:00'));
 await expect('POST','/appointments',409,a,make(patient.id,other.id,'10:30'));
 const adjacent=await expect('POST','/appointments',201,a,make(patient.id,prof.id,'11:30',30));
 await expect('PUT','/appointments/'+adjacent.id,409,a,{appointmentTime:'11:15'});
 await expect('PUT','/appointments/'+adjacent.id,200,a,{appointmentTime:'12:00'});
 await expect('PUT','/appointments/'+slot.id,409,clin,{status:'completed',appointmentTime:'10:30'});
 await expect('PUT','/appointments/'+slot.id,200,clin,{status:'cancelled'});
 await expect('POST','/appointments',201,a,make(patient.id,prof.id,'10:30',30));
 await expect('PUT','/appointments/'+slot.id,409,a,{status:'scheduled'});
 });
 await t.test('PDF final: permisos, texto legible, bytes estables y registro de descarga',async()=>{
 const download=token=>fetch(base+'/reports/'+report.id+'/pdf',{headers:token?{Cookie:token}:{}});
 assert.equal((await download(null)).status,401);assert.equal((await download(otherToken)).status,404);
 const res=await download(clin);assert.equal(res.status,200);assert.equal(res.headers.get('content-type'),'application/pdf');assert.equal(res.headers.get('cache-control'),'no-store');assert.match(res.headers.get('content-disposition'),/^attachment;/);
 const aPdf=Buffer.from(await res.arrayBuffer()),adminPdf=Buffer.from(await (await download(a)).arrayBuffer());assert.equal(aPdf.subarray(0,4).toString(),'%PDF');assert.ok(aPdf.equals(adminPdf));
 const dir=mkdtempSync(join(tmpdir(),'kine-pdf-'));try{const file=join(dir,'report.pdf');writeFileSync(file,aPdf);const extracted=execFileSync('pdftotext',[file,'-'],{encoding:'utf8'});assert.match(extracted,/KINE TOTAL/);assert.match(extracted,/Revisión ficticia/);assert.match(extracted,/Informe de evolución/);assert.match(extracted,/Página 1 de 1/)}finally{rmSync(dir,{recursive:true,force:true})}
 assert.equal((await db.query("SELECT count(*)::int n FROM audit_events WHERE action='download_pdf' AND entityid=$1",[report.id])).rows[0].n,2);
 });
 await t.test('circuito integrado: cierre atómico, autor, paciente y tratamiento inmutable',async()=>{
 const ap=await expect('POST','/appointments',201,a,{patientId:patient.id,professionalId:prof.id,appointmentDate:'2027-02-06',appointmentTime:'09:00',durationMinutes:45,reason:'QA integración'});
 const path='/appointments/'+ap.id+'/care',payPath='/appointments/'+ap.id+'/payment';
 const b={notes:'Registro ficticio',treatmentPerformed:'Tratamiento ficticio',followupPlan:'Plan ficticio'};
 await expect('POST',payPath,409,a,{amount:34900,paymentMethod:'transfer'});
 await expect('POST',path,403,a,b);await expect('POST',path,404,otherToken,b);
 await expect('POST',path,400,clin,{...b,treatmentPerformed:''});
 await expect('POST',path,409,clin,{...b,patientId:patient2.id});
 assert.equal((await expect('GET',path,200,clin)).clinical,null);
 const pair=await Promise.all([req('POST',path,clin,b),req('POST',path,clin,b)]);assert.deepEqual(pair.map(x=>x.status).sort(),[200,201]);assert.equal(pair[0].data.clinical.id,pair[1].data.clinical.id);
 const e=pair[0].data.clinical;assert.equal(e.appointmentId,ap.id);assert.equal(e.evolutionDate,ap.appointmentDate);assert.equal(e.treatmentPerformed,b.treatmentPerformed);
 await expect('POST',path,409,clin,{...b,notes:'Cambio'});await expect('PUT','/evolutions/'+e.id,409,clin,{notes:'Cambio'});
 assert.equal((await expect('GET',path,200,clin)).appointment.status,'completed');
 await expect('GET',path,404,otherToken);await expect('POST',payPath,403,clin,{amount:34900,paymentMethod:'transfer'});
 const pay={amount:34900,paymentMethod:'transfer',description:'Prueba interna'};
 await expect('POST',payPath,400,a,{...pay,status:'paid'});
 const pp=await Promise.all([req('POST',payPath,a,pay),req('POST',payPath,a,pay)]);assert.deepEqual(pp.map(x=>x.status).sort(),[200,201]);assert.equal(pp[0].data.payment.id,pp[1].data.payment.id);
 const payment=pp[0].data.payment;assert.equal(payment.appointmentId,ap.id);assert.equal(payment.amount,34900);
 await expect('POST',payPath,409,a,{...pay,amount:1});
 const rs=await Promise.all([req('PUT','/payments/'+payment.id,a,{status:'paid'}),req('PUT','/payments/'+payment.id,a,{status:'paid'})]);assert.deepEqual(rs.map(x=>x.status).sort(),[200,409]);
 await expect('PUT','/payments/'+payment.id,409,a,{amount:1});assert.equal((await expect('GET',path,200,a)).payment.amount,34900);
 assert.equal((await expect('GET',path,200,clin)).payment,undefined);
 assert.equal((await db.query('SELECT count(*)::int n FROM evolutions WHERE appointmentid=$1',[ap.id])).rows[0].n,1);
 assert.equal((await db.query('SELECT count(*)::int n FROM payments WHERE appointmentid=$1',[ap.id])).rows[0].n,1);
 });
 await t.test('suspensión, reactivación y cierre revocan sesiones',async()=>{
 await expect('PUT','/professionals/'+prof.id+'/access',200,a,{active:false});await expect('GET','/patients',401,clin);await expect('POST','/auth/login',401,null,{email:'clin@example.invalid',password:clinPassword});
 await expect('PUT','/professionals/'+prof.id+'/access',200,a,{active:true});await expect('GET','/patients',401,clin);
 const fresh=(await expect('POST','/auth/login',200,null,{email:'clin@example.invalid',password:clinPassword})).session;
 await expect('GET','/patients',200,fresh);await expect('POST','/auth/logout',204,fresh,{});await expect('GET','/patients',401,fresh);
 });
 await t.test('alta atómica y aislamiento de dos kinesiólogos invitados',async()=>{
 const A=await expect('POST','/professionals',201,a,{...professional(99000030,'isolated-a@example.invalid'),invite:true});
 const B=await expect('POST','/professionals',201,a,{...professional(99000031,'isolated-b@example.invalid'),invite:true});
 assert.equal(A.accountStatus,'invited');assert.equal(A.invitation.delivery,'manual');assert.equal(A.invitation.expiresInHours,24);assert.notEqual(A.invitation.token,B.invitation.token);
 await expect('POST','/professionals',409,a,{...professional(99000032,'isolated-a@example.invalid'),invite:true});
 await expect('POST','/professionals',409,a,{...professional(99000033,adminEmail),invite:true});
 const listing=await expect('GET','/professionals',200,a);assert.equal(listing.filter(x=>x.correo==='isolated-a@example.invalid').length,1);assert.equal(listing.find(x=>x.id===A.id).accountStatus,'invited');assert.ok(!JSON.stringify(listing).includes(A.invitation.token));
 const apw=password(),bpw=password();
 await expect('POST','/auth/login',401,null,{email:A.correo,password:apw});
 const activation=await expect('POST','/auth/accept-invitation',201,null,{token:A.invitation.token,password:apw,role:'admin'});assert.equal(activation.email,A.correo);
 await expect('POST','/auth/accept-invitation',400,null,{token:A.invitation.token,password:apw});
 await expect('POST','/auth/accept-invitation',201,null,{token:B.invitation.token,password:bpw});
 const ac=(await expect('POST','/auth/login',200,null,{email:A.correo,password:apw}));const bc=(await expect('POST','/auth/login',200,null,{email:B.correo,password:bpw}));
 assert.equal(ac.user.role,'kinesiologo');assert.equal(bc.user.role,'kinesiologo');
 const aToken=ac.session,bToken=bc.session;
 for(const session of [aToken,bToken])for(const resource of ['patients','appointments','reports','payments','evolutions'])assert.deepEqual(await expect('GET','/'+resource,200,session),[]);
 const pA=await expect('POST','/patients',201,a,pat(99000034));const pB=await expect('POST','/patients',201,a,pat(99000035));
 async function make(p,pr,session,amount){const visit=await expect('POST','/appointments',201,a,{patientId:p.id,professionalId:pr.id,appointmentDate:'2027-03-05',appointmentTime:'10:00',reason:'Prueba aislada'});await expect('POST','/appointments/'+visit.id+'/care',201,session,{notes:'Nota ficticia',treatmentPerformed:'Tratamiento ficticio',followupPlan:'Seguimiento ficticio'});const report=await expect('POST','/reports',201,session,{patientId:p.id,reportName:'Informe ficticio',reportType:'evolution',startDate:'2027-03-05',endDate:'2027-03-05',description:'Ficticio'});await expect('PUT','/reports/'+report.id,200,session,{status:'final'});const result=await expect('POST','/appointments/'+visit.id+'/payment',201,a,{amount,paymentMethod:'transfer'});return {visit,report,payment:result.payment}}
 const x=await make(pA,A,aToken,31000),y=await make(pB,B,bToken,42000);
 for(const [own,foreign,p,pr,session] of [[x,y,pA,A,aToken],[y,x,pB,B,bToken]]){
  assert.deepEqual((await expect('GET','/patients',200,session)).map(z=>z.id),[p.id]);
  assert.deepEqual((await expect('GET','/professionals',200,session)).map(z=>z.id),[pr.id]);
  for(const [resource,record] of [['appointments',own.visit],['reports',own.report],['payments',own.payment]])assert.deepEqual((await expect('GET','/'+resource,200,session)).map(z=>z.id),[record.id]);
  assert.equal((await expect('GET','/evolutions',200,session)).length,1);
  assert.equal((await fetch(base+'/reports/'+own.report.id+'/pdf',{headers:{Cookie:session}})).status,200);
  assert.equal((await fetch(base+'/reports/'+foreign.report.id+'/pdf',{headers:{Cookie:session}})).status,404);
  await expect('GET','/appointments/'+foreign.visit.id+'/care',404,session);
  await expect('PUT','/payments/'+foreign.payment.id,403,session,{status:'paid'});
  await expect('PUT','/payments/'+own.payment.id,403,session,{status:'paid'});
  const monthly=await expect('GET','/professionals/'+pr.id+'/patients?year=2027&month=3',200,session);assert.equal(monthly.patients[0].appointmentId,own.visit.id);assert.equal(monthly.patients[0].id,p.id);
 }
 assert.equal((await expect('GET','/professionals',200,a)).find(z=>z.id===A.id).accountStatus,'active');
 assert.ok((await expect('GET','/payments',200,a)).some(z=>z.id===x.payment.id));assert.ok((await expect('GET','/payments',200,a)).some(z=>z.id===y.payment.id));
 });
 await t.test('correo de invitación: piloto autorizado, perfil persistente aunque falle proveedor',async()=>{
 const pilot='pilot@example.com';let state='failed',calls=[];
 await stop();await start({syntheticOnly:true,invitationMailer:{allowsRecipient:e=>e===pilot,send:async ({email,token})=>{if(email!==pilot)return {delivery:'manual'};calls.push({email,token});return {delivery:state}}}});
 const candidate={...professional(99000036,pilot),invite:true,telefono:'000000000'};
 await expect('POST','/professionals',400,a,{...candidate,correo:'unauthorized@example.com'});
 assert.equal(calls.length,0);
 const p=await expect('POST','/professionals',201,a,candidate);
 assert.equal(p.invitation.delivery,'failed');assert.equal(calls.length,1);
 assert.equal((await expect('GET','/professionals',200,a)).find(z=>z.id===p.id).accountStatus,'invited');
 state='accepted';const renew=await expect('POST','/professionals/'+p.id+'/invitation',201,a,{});assert.equal(renew.delivery,'accepted');assert.equal(calls.length,2);
 assert.notEqual(renew.token,p.invitation.token);
 const pw=password();await expect('POST','/auth/accept-invitation',400,null,{token:p.invitation.token,password:pw});
 await expect('POST','/auth/accept-invitation',201,null,{token:renew.token,password:pw});
 const signed=await expect('POST','/auth/login',200,null,{email:pilot,password:pw});assert.equal(signed.user.role,'kinesiologo');
 assert.deepEqual(await expect('GET','/patients',200,signed.session),[]);
 await expect('POST','/professionals',403,signed.session,{...candidate,correo:'other@example.com'});assert.equal(calls.length,2);
 await expect('POST','/patients',400,a,{...pat(99000037),phone:'123456789'});
 await stop();await start();
 });
 await t.test('servidor no conserva cookies en claro',async()=>{const raw=a.split('=')[1];assert.equal((await db.query('SELECT count(*)::int n FROM sessions WHERE tokenhash=$1',[raw])).rows[0].n,0);assert.ok((await db.query('SELECT count(*)::int n FROM sessions WHERE length(tokenhash)=64')).rows[0].n>0)});
 await t.test('módulos no implementados no simulan éxito',async()=>{await expect('GET','/reports',200,a);await expect('GET','/messages',501,a)});
});
