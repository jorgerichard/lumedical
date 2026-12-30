import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { Pool } from 'pg';
const base='https://127.0.0.1:8443',api=base+'/api';
const pass=()=>randomBytes(24).toString('base64url');
function rut(n){const x=String(n);let sum=0,m=2;for(let i=x.length-1;i>=0;i--){sum+=Number(x[i])*m;m=m===7?2:m+1}const dv=11-sum%11;return x+'-'+(dv===11?'0':dv===10?'K':dv)}
async function req(method,path,session,body,origin=base,csrf=true){
 const headers={'Content-Type':'application/json',Origin:origin};
 if(csrf)headers['X-Kine-Request']='1';if(session)headers.Cookie=session;
 const r=await fetch(api+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),redirect:'manual'});
 return {code:r.status,body:r.status===204?null:await r.json(),headers:r.headers}
}
async function expect(method,path,code,session,body){
 const r=await req(method,path,session,body);assert.equal(r.code,code,`${method} ${path}`);
 if(path==='/auth/login'&&code===200){
  assert.equal(r.body.token,undefined);const c=r.headers.get('set-cookie');assert.match(c,/; Secure/);assert.match(c,/; HttpOnly/);assert.match(c,/SameSite=Strict/);return c.split(';')[0]
 }
 return r.body;
}
test('HTTPS confiable, mínimo privilegio, aislamiento y registros clínicos sintéticos',async t=>{
 let admin,clin,other,p1,p2,pr1,pr2;
 const db=new Pool({connectionString:process.env.APP_TEST_DATABASE_URL});t.after(()=>db.end());
 await t.test('certificado validado por cliente; política web y sin API HTTP',async()=>{
  const page=await fetch(base+'/login');assert.equal(page.status,200);assert.match(await page.text(),/Kine Total/);
  assert.match(page.headers.get('strict-transport-security'),/max-age=/);
  assert.match(page.headers.get('content-security-policy'),/frame-ancestors 'none'/);
  assert.equal(page.headers.get('cache-control'),'no-store');
  assert.equal((await req('GET','/health')).code,200);
  await assert.rejects(fetch('http://127.0.0.1:3002/api/health'));
 });
 await t.test('sesión segura y CSRF',async()=>{await expect('GET','/patients',401);admin=await expect('POST','/auth/login',200,null,{email:process.env.ADMIN_EMAIL,password:process.env.ADMIN_PASSWORD});assert.equal((await req('POST','/patients',admin,{},'https://wrong.example.invalid')).code,403);assert.equal((await req('POST','/patients',admin,{},base,false)).code,403)});
 await t.test('crear profesionales, asignaciones y pacientes sintéticos',async()=>{
  const p=async(n,email)=>expect('POST','/professionals',201,admin,{firstName:'QA',lastName:'Profesional',rut:rut(n),correo:email,role:'kinesiologo'});
  pr1=await p(99000201,'qa-a@example.invalid');pr2=await p(99000202,'qa-b@example.invalid');
  const pw1=pass(),pw2=pass();
  const i1=await expect('POST','/professionals/'+pr1.id+'/invitation',201,admin,{});const i2=await expect('POST','/professionals/'+pr2.id+'/invitation',201,admin,{});await expect('POST','/auth/accept-invitation',201,null,{token:i1.token,password:pw1});await expect('POST','/auth/accept-invitation',201,null,{token:i2.token,password:pw2});
  clin=await expect('POST','/auth/login',200,null,{email:'qa-a@example.invalid',password:pw1});other=await expect('POST','/auth/login',200,null,{email:'qa-b@example.invalid',password:pw2});
  const pat=n=>expect('POST','/patients',201,admin,{rut:rut(n),firstName:'QA',lastName:'Ficticio',birthDate:'1990-01-01',phone:'000000000',state:'Puente Alto'});
  p1=await pat(99000203);p2=await pat(99000204);
  await expect('POST','/patient-professional/assign',201,admin,{patientId:p1.id,professionalId:pr1.id});
  await expect('POST','/patient-professional/assign',201,admin,{patientId:p2.id,professionalId:pr2.id});
 });
 await t.test('cada profesional ve solo sus fichas, agenda y evolución',async()=>{
  assert.deepEqual((await expect('GET','/patients',200,clin)).map(x=>x.id),[p1.id]);
  assert.deepEqual((await expect('GET','/patients',200,other)).map(x=>x.id),[p2.id]);
  const b={patientId:p1.id,professionalId:pr1.id,appointmentDate:'2027-02-10',appointmentTime:'10:00',reason:'QA',status:'scheduled'};
  const appointment=await expect('POST','/appointments',201,clin,b);await expect('POST','/appointments',404,other,b);
  await expect('POST','/appointments/'+appointment.id+'/care',201,clin,{notes:'QA sintético',treatmentPerformed:'Tratamiento ficticio',followupPlan:'Seguimiento QA'});
  assert.equal((await expect('GET','/evolutions',200,other)).length,0);
  const linked=await expect('POST','/appointments/'+appointment.id+'/payment',201,admin,{amount:34900,paymentMethod:'transfer'});await expect('PUT','/payments/'+linked.payment.id,200,admin,{status:'paid'});
  assert.equal((await expect('GET','/payments',200,other)).length,0);
  const report=await expect('POST','/reports',201,clin,{patientId:p1.id,reportName:'Informe QA',reportType:'evolution',startDate:'2027-02-10',endDate:'2027-02-10',description:'Contenido ficticio'});
  await expect('PUT','/reports/'+report.id,200,clin,{status:'final'});
  const pdf=await fetch(api+'/reports/'+report.id+'/pdf',{headers:{Cookie:clin}});assert.equal(pdf.status,200);assert.equal(pdf.headers.get('content-type'),'application/pdf');assert.equal(Buffer.from(await pdf.arrayBuffer()).subarray(0,4).toString(),'%PDF');
  assert.equal((await expect('GET','/reports',200,other)).length,0);
  await expect('GET','/patient-professional/professional/'+pr1.id+'/patients',200,clin);
  await expect('GET','/patient-professional/patient/'+p1.id+'/professionals',200,clin);
 });
 await t.test('superficie estricta, cuentas privadas y control de intentos',async()=>{
  await expect('POST','/professionals/'+pr1.id+'/account',403,admin,{password:pass()});
  await expect('POST','/evolutions',409,clin,{patientId:p1.id,professionalId:pr1.id,notes:'QA'});
  await expect('POST','/payments',409,admin,{patientId:p1.id,professionalId:pr1.id,amount:1});
  await expect('POST','/auth/login/extra',404,null,{email:'qa-a@example.invalid',password:'incorrecta'});
  const invalid=await fetch(api+'/patients',{method:'POST',headers:{Origin:base,'X-Kine-Request':'1','Content-Type':'application/json-invalid',Cookie:admin},body:'{}'});assert.equal(invalid.status,415);
  const large=await fetch(api+'/patients',{method:'POST',headers:{Origin:base,'X-Kine-Request':'1','Content-Type':'application/json',Cookie:admin},body:JSON.stringify({x:'x'.repeat(66000)})});assert.equal(large.status,413);
  for(let n=0;n<8;n++)await expect('POST','/auth/login',401,null,{email:'attempts@example.invalid',password:'fake-pass'});
  await expect('POST','/auth/login',429,null,{email:'attempts@example.invalid',password:'fake-pass'});
  assert.equal((await expect('GET','/auth/profile',200,clin)).user.passwordHash,undefined);
 });
 await t.test('revocación concurrente impide una escritura que estaba esperando',async()=>{
  const profile=await expect('GET','/auth/profile',200,clin),id=profile.user.id;
  const lock=await db.connect();let pending;try{
   await lock.query('BEGIN');await lock.query('SELECT id FROM users WHERE id=$1 FOR UPDATE',[id]);
   pending=req('POST','/appointments',clin,{patientId:p1.id,professionalId:pr1.id,appointmentDate:'2027-03-01',appointmentTime:'09:00',durationMinutes:30,reason:'QA revoked'});
   let blocked=false;for(let n=0;n<40;n++){await lock.query('SELECT pg_stat_clear_snapshot()');const x=await lock.query("SELECT count(*)::int AS n FROM pg_stat_activity WHERE pid<>pg_backend_pid() AND wait_event_type='Lock' AND query LIKE 'SELECT u.id FROM users u JOIN sessions s%'");if(x.rows[0].n){blocked=true;break}await new Promise(r=>setTimeout(r,50))}
   assert.ok(blocked,'La prueba debe alcanzar la espera del bloqueo de usuario');await lock.query('UPDATE users SET active=0 WHERE id=$1',[id]);await lock.query('UPDATE sessions SET revokedAt=now() WHERE userId=$1 AND revokedAt IS NULL',[id]);await lock.query('COMMIT');
   assert.equal((await pending).code,401);
   assert.equal((await db.query("SELECT count(*)::int n FROM appointments WHERE reason='QA revoked'")).rows[0].n,0);
  }finally{await lock.query('ROLLBACK').catch(()=>{});lock.release();if(pending)await pending.catch(()=>{})}
  await expect('PUT','/professionals/'+pr1.id+'/access',200,admin,{active:true});await expect('GET','/patients',401,clin);
 });
 await t.test('rol API sin DDL ni modificación/borrado de auditoría',async()=>{
  const deny=q=>assert.rejects(db.query(q),e=>e.code==='42501');
  await deny('UPDATE audit_events SET action=\'x\' WHERE false');await deny('DELETE FROM audit_events WHERE false');await deny('CREATE TABLE public.forbidden_test (id int)');await deny('DELETE FROM patients WHERE false');await deny('DELETE FROM reports WHERE false');
  assert.equal((await db.query('SELECT count(*)::int n FROM patients')).rows[0].n,2);
 });
 // Intentionally leave synthetic state and active sessions for the restore rehearsal.
});
