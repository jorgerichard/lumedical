import http from 'node:http';
import {decodeTotpSecret,matchTotp} from './admin-totp.mjs';
import {renderClinicalPdf} from './report-pdf.mjs';
import {createInvitationMailer} from './invitation-email.mjs';
import { Pool, types } from 'pg';
import { AsyncLocalStorage } from 'node:async_hooks';
import { readFileSync } from 'node:fs';
import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import { fileURLToPath } from 'node:url';
const roles=['medico','kinesiologo','enfermera','quiropractico'];
types.setTypeParser(1082, v => v);
types.setTypeParser(1083, v => v.slice(0,5));
const context = new AsyncLocalStorage();
const requestAuth = new AsyncLocalStorage();
const names=['firstName','lastName','passwordHash','userId','patientId','professionalId','birthDate','postalCode','createdAt','appointmentDate','appointmentTime','evolutionDate','paymentMethod','paymentDate','patientFirstName','patientName','patientLastName','patientPhone','patientCity','patientState','professionalFirstName','professionalLastName','professionalRole','professionalRut','actorId','entityType','entityId','tokenHash','expiresAt','revokedAt','accountStatus','inviteExpiresAt','reportName','reportType','startDate','endDate','finalizedAt','reportSnapshot','mfaLastStep','inviteDelivery','durationMinutes','appointmentId','treatmentPerformed','followupPlan','recordedAt'];
const keys=Object.fromEntries(names.map(k=>[k.toLowerCase(),k]));
const mapRow=r=>Object.fromEntries(Object.entries(r).map(([k,v])=>[keys[k]??k,v]));
export async function openDb(url=process.env.DATABASE_URL,{migrate=true}={}) {
 if(!url) throw Error('DATABASE_URL es obligatorio');
 const db=new Pool({connectionString:url,max:10,connectionTimeoutMillis:5000,statement_timeout:10000});
 try {if(migrate)await db.query(readFileSync(new URL('./schema.sql',import.meta.url),'utf8'));else {const result=await db.query('SELECT version FROM schema_versions WHERE version IN (1,2,3,4)');if(result.rowCount!==4)throw Error('Esquema de base de datos no preparado')}return db;}catch(e){await db.end();throw e}
}
const query=async(db,sql,params)=>{let ix=0;const q=sql.replace(/\?/g,()=>'$'+(++ix)); return (context.getStore()??db).query(q,params)};
const one=async(db,sql,...params)=>{const r=await query(db,sql,params);return r.rows[0]===undefined?undefined:mapRow(r.rows[0])};
const all=async(db,sql,...params)=>(await query(db,sql,params)).rows.map(mapRow);
const run=async(db,sql,...params)=>({changes:(await query(db,sql,params)).rowCount});
const transaction=async(db,fn)=>{if(context.getStore())return fn();const client=await db.connect();try{await client.query('BEGIN');const auth=requestAuth.getStore();if(auth?.id){const locked=await client.query('SELECT u.id FROM users u JOIN sessions s ON s.userId=u.id WHERE u.id=$1 AND s.tokenHash=$2 AND u.active=1 AND s.revokedAt IS NULL AND s.expiresAt>now() FOR UPDATE OF u',[auth.id,auth.tokenHash]);must(locked.rowCount===1,401,'Sesión inválida o vencida')}const r=await context.run(client,fn);await client.query('COMMIT');return r}catch(e){await client.query('ROLLBACK');throw e}finally{client.release()}};
const err=(status,mensaje)=>Object.assign(new Error(mensaje),{status});
const must=(ok,status,msg)=>{if(!ok)throw err(status,msg)};
const text=(v,max=200,required=true)=>{must(typeof v==='string' || (!required&&v==null),400,'Campo inválido');const s=(v??'').trim();must(s.length<=max&&(!required||s.length>0),400,'Campo obligatorio o demasiado largo');return s};
const email=(v)=>{let s=text(v,254).toLowerCase();must(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s),400,'Correo inválido');return s};
const pass=(v)=>{must(typeof v==='string'&&v.length>=12&&v.length<=128,400,'Contraseña: entre 12 y 128 caracteres');return v};
const date=(v)=>{let s=text(v,10);must(/^\d{4}-\d{2}-\d{2}$/.test(s)&&!Number.isNaN(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s,400,'Fecha inválida');return s};
const time=(v)=>{const s=text(v,8);must(/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(s),400,'Hora inválida');return s.slice(0,5)};
const rut=(v)=>{const s=text(v,15).replace(/[.\-\s]/g,'').toUpperCase();must(/^\d{7,8}[0-9K]$/.test(s),400,'RUT inválido');let sum=0,m=2;for(let i=s.length-2;i>=0;i--){sum+=Number(s[i])*m;m=m===7?2:m+1}const dv=11-sum%11;must(s.at(-1)===(dv===11?'0':dv===10?'K':String(dv)),400,'RUT inválido');return s.slice(0,-1)+'-'+s.at(-1)};
const hash=(p)=>{const salt=randomBytes(16).toString('hex');return salt+':'+scryptSync(p,salt,64,{N:32768,r:8,p:1,maxmem:64*1024*1024}).toString('hex')};
const equals=(a,b)=>{if(typeof a!=='string'||typeof b!=='string')return false;const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&timingSafeEqual(x,y)};
const verifyPass=(p,h)=>{const [salt,digest]=h.split(':');return equals(scryptSync(p,salt,64,{N:32768,r:8,p:1,maxmem:64*1024*1024}).toString('hex'),digest)};
const safeUser=({passwordHash,mfaLastStep,...u})=>u;
export async function createUser(db,data,role='admin'){
 must(role==='admin'||roles.includes(role),400,'Rol inválido');
 const user={id:randomUUID(),firstName:text(data.firstName),lastName:text(data.lastName),email:email(data.email),passwordHash:hash(pass(data.password)),role};
 await run(db,'INSERT INTO users(id,firstName,lastName,email,passwordHash,role) VALUES(?,?,?,?,?,?)',...Object.values(user));return safeUser(user);
}
const audit=(db,u,action,type,id)=>run(db,'INSERT INTO audit_events(actorId,action,entityType,entityId) VALUES(?,?,?,?)',u.id,action,type,id);
const tokenHash=t=>createHash('sha256').update(t).digest('hex');
const rawCookie=req=>{const v=String(req.headers.cookie??'').split(';').map(x=>x.trim()).find(x=>x.startsWith('kt_session='))?.slice(11);return /^[A-Za-z0-9_-]{43}$/.test(v??'')?v:null};
const cookie=(value,secure,maxAge=3600)=>'kt_session='+value+'; Path=/api; HttpOnly; SameSite=Strict; Max-Age='+maxAge+(secure?'; Secure':'');
async function authenticate(req,db){
 const raw=rawCookie(req);must(raw,401,'Sesión requerida');
 const u=await one(db,'SELECT u.id,u.firstName,u.lastName,u.email,u.role,u.active FROM sessions s JOIN users u ON u.id=s.userId WHERE s.tokenHash=? AND s.revokedAt IS NULL AND s.expiresAt>now() AND u.active=1',tokenHash(raw));must(u,401,'Sesión inválida o vencida');return u;
}
const admin=(u)=>must(u.role==='admin',403,'Acceso restringido');
const professionalFor=async(db,u)=>(await one(db,'SELECT id FROM professionals WHERE userId=?',u.id))?.id;
const assigned=async(db,u,patientId)=>u.role==='admin'||!!(await one(db,'SELECT 1 FROM assignments WHERE patientId=? AND professionalId=?',patientId,await professionalFor(db,u)??''));
const getPatient=async(db,u,id)=>{const row=await one(db,'SELECT * FROM patients WHERE id=? AND archived=0',id);must(row&&await assigned(db,u,id),404,'Paciente no encontrado');return row};
const getProfessional=async(db,id)=>{const row=await one(db,'SELECT id,userId,firstName,lastName,rut,correo,telefono,direccion,role FROM professionals WHERE id=?',id);must(row,404,'Profesional no encontrado');return row};
const ensurePair=async(db,u,pid,prid)=>{await getPatient(db,u,pid);await getProfessional(db,prid);must(u.role==='admin'||await professionalFor(db,u)===prid,403,'Profesional no autorizado');must(await one(db,'SELECT 1 FROM assignments WHERE patientId=? AND professionalId=?',pid,prid),409,'Paciente no asignado a ese profesional')};
const patientRows=async(db,u)=>u.role==='admin'?all(db,'SELECT * FROM patients WHERE archived=0 ORDER BY lastName,firstName'):all(db,'SELECT p.* FROM patients p JOIN assignments a ON a.patientId=p.id WHERE p.archived=0 AND a.professionalId=? ORDER BY p.lastName,p.firstName',await professionalFor(db,u)??'');
const professionalRows=(db,u,onboarding=false)=>{
 const sql="SELECT p.id,p.userId,p.firstName,p.lastName,p.rut,p.correo,p.telefono,p.direccion,p.role,"+(onboarding?'p.inviteDelivery,':'')+"CASE WHEN u.active=1 THEN 'active' WHEN u.active=0 THEN 'suspended' WHEN p.inviteExpiresAt>now() THEN 'invited' ELSE 'unlinked' END accountStatus FROM professionals p LEFT JOIN users u ON u.id=p.userId";
 return u.role==='admin'?all(db,sql+' ORDER BY p.lastName,p.firstName'):all(db,sql+' WHERE p.userId=?',u.id);
};
const normalize=(v)=>String(v??'').normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase();
const filter=(rows,q)=>!q?rows:rows.filter(r=>normalize([r.firstName,r.lastName,r.rut,r.correo].join(' ')).includes(normalize(q)));
const patientValues=(b)=>{const birthDate=date(b.birthDate);must(typeof b.phone==='string'&&/^\d{9}$/.test(b.phone),400,'Teléfono inválido: 9 dígitos');must(birthDate<=new Date().toISOString().slice(0,10),400,'Fecha de nacimiento futura');return {rut:rut(b.rut),firstName:text(b.firstName),lastName:text(b.lastName),birthDate,phone:text(b.phone,30,false),address:text(b.address,300,false),city:text(b.city,100,false),state:text(b.state??b.comuna,100,false),postalCode:text(b.postalCode,20,false)}};
const professionalValues=(b)=>{must(roles.includes(b.role),400,'Rol profesional inválido');return {firstName:text(b.firstName),lastName:text(b.lastName),rut:rut(b.rut),correo:email(b.correo??b.email),telefono:text(b.telefono??b.phone,30,false),direccion:text(b.direccion??b.address,300,false),role:b.role}};
const reportValues=b=>{const startDate=date(b.startDate),endDate=date(b.endDate);must(endDate>=startDate,400,'Período inválido');must(['assessment','evolution','discharge'].includes(b.reportType),400,'Tipo de informe inválido');return {reportName:text(b.reportName),reportType:b.reportType,startDate,endDate,description:text(b.description,12000)}};
const meta={
 appointments:{fields:['appointmentDate','appointmentTime','durationMinutes','reason','status'], parse:b=>{const durationMinutes=b.durationMinutes??60;must(Number.isInteger(durationMinutes)&&durationMinutes>=15&&durationMinutes<=180&&durationMinutes%15===0,400,'Duración: 15 a 180 minutos');const appointmentDate=date(b.appointmentDate),appointmentTime=time(b.appointmentTime);const [h,m]=appointmentTime.split(':').map(Number);must(h*60+m+durationMinutes<=1440,400,'La cita debe finalizar el mismo día');return {appointmentDate,appointmentTime,durationMinutes,reason:text(b.reason,500,false),status:b.status??'scheduled'}},states:['scheduled','completed','cancelled']},
 evolutions:{fields:['evolutionDate','notes','status'],parse:b=>({evolutionDate:date(b.evolutionDate),notes:text(b.notes,10000),status:b.status??'active'}),states:['active','review','completed']},
 payments:{fields:['amount','status','paymentMethod','description','paymentDate'],parse:b=>{const amount=typeof b.amount==='string'&&/^\d+$/.test(b.amount)?Number(b.amount):b.amount;must(Number.isSafeInteger(amount)&&amount>0&&amount<=1000000000,400,'Monto CLP inválido');must(['credit_card','cash','transfer'].includes(b.paymentMethod),400,'Medio de pago inválido');return {amount,status:b.status??'pending',paymentMethod:b.paymentMethod,description:text(b.description,500,false),paymentDate:b.status==='paid'?(b.paymentDate?date(b.paymentDate):new Intl.DateTimeFormat('en-CA',{timeZone:'America/Santiago',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())):null}},states:['pending','paid','cancelled']}
};
const selectRecord=(db,kind,id,locked=false)=>one(db,'SELECT r.*, p.firstName patientFirstName, p.firstName patientName,p.lastName patientLastName,pr.firstName professionalFirstName,pr.lastName professionalLastName,pr.role professionalRole,pr.rut professionalRut FROM '+kind+' r JOIN patients p ON p.id=r.patientId JOIN professionals pr ON pr.id=r.professionalId WHERE r.id=?'+(locked?' FOR UPDATE OF r':''),id);
const recordRows=async(db,u,k,pid)=>{const sql='SELECT r.*,p.firstName patientFirstName,p.firstName patientName,p.lastName patientLastName,pr.firstName professionalFirstName,pr.lastName professionalLastName,pr.role professionalRole,pr.rut professionalRut FROM '+k+' r JOIN patients p ON p.id=r.patientId JOIN professionals pr ON pr.id=r.professionalId WHERE p.archived=0';const params=[];let where='';if(u.role!=='admin'){where+=' AND r.professionalId=?';params.push(await professionalFor(db,u)??'')}if(pid){await getPatient(db,u,pid);where+=' AND r.patientId=?';params.push(pid)}return all(db,sql+where+' ORDER BY r.id',...params)};
async function body(req){const chunks=[];let size=0;for await(const chunk of req){size+=chunk.length;must(size<=65536,413,'Solicitud demasiado grande');chunks.push(chunk)}try{const v=JSON.parse(Buffer.concat(chunks).toString()||'{}');must(v&&typeof v==='object'&&!Array.isArray(v),400,'Solicitud inválida');return v}catch{throw err(400,'JSON inválido')}}
function reply(res,status,data){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(status===204?'':JSON.stringify(data))}
export function createServer({db,origin='http://127.0.0.1:3000',secureCookies=true,allowLegacyFixtures=false,syntheticOnly=false,onboarding=false,adminTotpSecret,adminSetupEnabled=false,clinicalLab=false,invitationMailer=createInvitationMailer({mode:'manual'})}){
 must(secureCookies||/^http:\/\/127\.0\.0\.1:\d+$/.test(origin),500,'Cookies inseguras solo en laboratorio loopback');
 const totp=onboarding?decodeTotpSecret(adminTotpSecret):null;
 if(onboarding)must(!syntheticOnly&&!allowLegacyFixtures,500,'Onboarding must be isolated from demo fixtures');
 if(clinicalLab)must(onboarding&&!secureCookies&&process.env.NODE_ENV!=='production'&&!process.env.RAILWAY_PUBLIC_DOMAIN&&/^http:\/\/127\.0\.0\.1:\d+$/.test(origin),500,'Clinical candidate is loopback laboratory only');
 const demoPatient=v=>{if(syntheticOnly)must(v.rut.startsWith('99')&&v.phone==='000000000',400,'DEMO: utiliza RUT ficticio 99… y teléfono 000000000');return v};
 const demoProfessional=v=>{if(syntheticOnly)must(v.rut.startsWith('99')&&(v.correo.endsWith('@example.invalid')||invitationMailer.allowsRecipient(v.correo))&&(!v.telefono||v.telefono==='000000000'),400,'DEMO: RUT ficticio 99…, teléfono 000000000 y correo example.invalid o piloto autorizado');if(onboarding){must(v.role==='kinesiologo'&&invitationMailer.allowsRecipient(v.correo)&&!v.rut.startsWith('99')&&(!v.telefono||/^\d{9}$/.test(v.telefono))&&!v.direccion,400,'Usa datos de un kinesiólogo y correo válido; dirección no requerida');}return v};
 const deliver=async(email,token)=>{try{return await invitationMailer.send({email,token})}catch{return {delivery:'uncertain'}}};
 const inviteBudget=async()=>{if(onboarding){const {daily,hourly}=await one(db,"SELECT daily,hourly FROM onboarding_invite_budget");must(daily<20&&hourly<5,429,'Límite de invitaciones alcanzado; inténtalo más tarde')}};
 const finishInvite=async(prid,email,token)=>{const result=await deliver(email,token);if(onboarding){await run(db,'UPDATE professionals SET inviteDelivery=? WHERE id=? AND inviteHash=?',result.delivery,prid,tokenHash(token));return {expiresInHours:24,...result}}return {token,expiresInHours:24,...result}};
 const attempts=new Map();const dummy=hash('not-a-real-password');
 const rate=(keys)=>{const now=Date.now();for(const [k,a] of attempts)if(now-a.since>60000)attempts.delete(k);must(attempts.size<=10000,429,'Demasiados intentos; espera un minuto');for(const [k,limit] of keys){const a=attempts.get(k)??{count:0,since:now};must(a.count<limit,429,'Demasiados intentos; espera un minuto')}for(const [k] of keys){const a=attempts.get(k)??{count:0,since:now};a.count++;attempts.set(k,a)}};
 return http.createServer((req,res)=>requestAuth.run({},async()=>{
  try{
   if(req.headers.origin){must(req.headers.origin===origin,403,'Origen no autorizado');res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Vary','Origin');res.setHeader('Access-Control-Allow-Methods','GET,POST,PUT,DELETE,OPTIONS');res.setHeader('Access-Control-Allow-Headers','Content-Type,X-Kine-Request');res.setHeader('Access-Control-Allow-Credentials','true')}
   if(req.method==='OPTIONS')return reply(res,204,null);
   if(!['GET','HEAD'].includes(req.method)){must(req.headers.origin===origin&&req.headers['x-kine-request']==='1',403,'Origen o solicitud inválida');must(/^application\/json(?:\s*;|$)/i.test(String(req.headers['content-type']??'')),415,'Se requiere JSON')}
   const url=new URL(req.url,'http://localhost'),parts=url.pathname.split('/').filter(Boolean);must(parts[0]==='api',404,'Ruta no encontrada');const [,resource,id,sub,extra]=parts;const method=req.method;
   must(url.pathname==='/'+parts.join('/'),404,'Ruta no disponible');
   if(resource==='auth')must(parts.length===3,404,'Ruta no disponible');
   else if(resource==='health')must(parts.length===2,404,'Ruta no disponible');
   else if(resource==='patient-professional')must(parts.length<=6,404,'Ruta no disponible');
   else must(parts.length<=4,404,'Ruta no disponible');
   if(resource==='health'&&method==='GET'&&!id){await one(db,'SELECT 1');return reply(res,200,{status:'ok'})}
   if(resource==='auth'&&['admin-setup-info','admin-setup-accept'].includes(id)&&method==='POST'){
    must(onboarding&&adminSetupEnabled,404,'Ruta no encontrada');
    const b=await body(req);rate([['admin-setup-ip:'+(req.socket.remoteAddress??'local'),12]]);
    must(typeof b.token==='string'&&/^[A-Za-z0-9_-]{43}$/.test(b.token),400,'Activación inválida o vencida');
    const getSetup=async locked=>one(db,"SELECT id,email FROM admin_setup WHERE id=1 AND tokenHash=? AND expiresAt>now() AND consumedAt IS NULL"+(locked?' FOR UPDATE':''),tokenHash(b.token));
    if(id==='admin-setup-info'){const setup=await getSetup(false);must(setup&&!(await one(db,"SELECT 1 FROM users WHERE role='admin'")),400,'Activación inválida o vencida');return reply(res,200,{email:setup.email,totpSecret:adminTotpSecret})}
    pass(b.password);must(b.password.length>=16,400,'La contraseña ADMIN debe tener al menos 16 caracteres');
    const step=matchTotp(totp,b.otp);must(step!==null,400,'Código de autenticador incorrecto');
    const result=await transaction(db,async()=>{const setup=await getSetup(true);must(setup&&!(await one(db,"SELECT 1 FROM users WHERE role='admin'")),400,'Activación inválida o vencida');const user=await createUser(db,{firstName:'Admin',lastName:'Kine Total',email:setup.email,password:b.password},'admin');await run(db,'UPDATE users SET mfaLastStep=? WHERE id=?',step,user.id);await run(db,'UPDATE admin_setup SET consumedAt=now() WHERE id=1');await audit(db,user,'activate_admin','user',user.id);return user.email});
    return reply(res,201,{message:'Administrador activado',email:result});
   }
   if(resource==='auth'&&id==='login'&&method==='POST'){
    const b=await body(req),e=email(b.email);const ip='login-ip:'+(req.socket.remoteAddress??'local'),account='login-account:'+e;
    rate([[ip,60],[account,8]]);const user=await one(db,'SELECT * FROM users WHERE email=? AND active=1',e);
    const password=typeof b.password==='string'&&b.password.length<=128?b.password:'';
    must(verifyPass(password,user?.passwordHash??dummy)&&user,401,'Credenciales inválidas');
    const step=onboarding&&user.role==='admin'?matchTotp(totp,b.otp):null; if(onboarding&&user.role==='admin')must(step!==null,401,'Código de autenticación incorrecto o vencido');
    const t=randomBytes(32).toString('base64url');
    await transaction(db,async()=>{must(await one(db,'SELECT id FROM users WHERE id=? AND active=1 FOR UPDATE',user.id),401,'Credenciales inválidas');if(onboarding&&user.role==='admin')must((await run(db,'UPDATE users SET mfaLastStep=? WHERE id=? AND (mfaLastStep IS NULL OR mfaLastStep<?)',step,user.id,step)).changes===1,401,'Código ya utilizado; espera uno nuevo');const prior=rawCookie(req);if(prior)await run(db,'UPDATE sessions SET revokedAt=now() WHERE tokenHash=? AND revokedAt IS NULL',tokenHash(prior));await run(db,"INSERT INTO sessions(tokenHash,userId,expiresAt) VALUES(?,?,now()+interval '1 hour')",tokenHash(t),user.id);await audit(db,user,'login','session',user.id)});
    attempts.delete(account);res.setHeader('Set-Cookie',cookie(t,secureCookies));return reply(res,200,{user:safeUser(user)});

   }
   if(resource==='auth'&&id==='accept-invitation'&&method==='POST'){
    const b=await body(req);rate([['invite-ip:'+(req.socket.remoteAddress??'local'),40]]);must(typeof b.token==='string'&&/^[A-Za-z0-9_-]{43}$/.test(b.token),400,'Invitación inválida o vencida');pass(b.password);if(onboarding)must(b.privacyAccepted===true,400,'Confirma que has leído el aviso de incorporación');
    const activated=await transaction(db,async()=>{const pr=await one(db,'SELECT id,firstName,lastName,correo,role FROM professionals WHERE inviteHash=? AND inviteExpiresAt>now() AND userId IS NULL FOR UPDATE',tokenHash(b.token));must(pr,400,'Invitación inválida o vencida');const user=await createUser(db,{firstName:pr.firstName,lastName:pr.lastName,email:pr.correo,password:b.password},pr.role);await run(db,'UPDATE professionals SET userId=?,inviteHash=NULL,inviteExpiresAt=NULL WHERE id=?',user.id,pr.id);await audit(db,user,'accept_invitation','professional',pr.id);if(onboarding)await audit(db,user,'acknowledge_notice_v1','professional',pr.id);return user.email});return reply(res,201,{message:'Cuenta activada',email:activated});
   }
   if(resource==='auth'&&id==='register'&&method==='POST')throw err(403,'Registro público deshabilitado; solicite acceso al administrador');
   if(resource==='auth'&&id==='logout'&&method==='POST'){const raw=rawCookie(req);if(raw)await transaction(db,async()=>{const sess=await one(db,'SELECT userId FROM sessions WHERE tokenHash=? AND revokedAt IS NULL',tokenHash(raw));if(sess){await one(db,'SELECT id FROM users WHERE id=? FOR UPDATE',sess.userId);const result=await run(db,'UPDATE sessions SET revokedAt=now() WHERE tokenHash=? AND revokedAt IS NULL',tokenHash(raw));if(result.changes)await audit(db,{id:sess.userId},'logout','session',sess.userId)}});res.setHeader('Set-Cookie',cookie('',secureCookies,0));return reply(res,204,null)}
   const u=await authenticate(req,db);if(!['GET','HEAD'].includes(method))Object.assign(requestAuth.getStore(),{id:u.id,tokenHash:tokenHash(rawCookie(req))});
   if(resource==='auth'&&id==='profile'&&method==='GET')return reply(res,200,{user:u});
   // Explicitly disabled on Railway. Only synthetic fixtures in the isolated candidate DB.
   if(resource==='clinical-lab'){
    must(clinicalLab&&onboarding,403,'El candidato clínico no está habilitado en este entorno');
    must((await one(db,'SELECT current_database() AS name')).name==='kine_clinical_lab',403,'Base de laboratorio requerida');
    must(['admin','kinesiologo'].includes(u.role),403,'Acceso restringido');
    const isAdmin=u.role==='admin',prof=await professionalFor(db,u);
    const scope=(alias='p')=>isAdmin?'':' AND '+alias+'.professional_id=?';
    const args=isAdmin?[]:[prof??''];
    // Administrative intake may write the seven fields, but routine scheduling never reads clinical text.
    const schedulingPatient='p.id,p.name,p.address,p.professional_id';
    const patient=(pid)=>one(db,'SELECT '+(isAdmin?schedulingPatient:'p.*')+' FROM clinical_candidate.patients p WHERE p.id=?'+scope(),pid,...args);
    const visit=(aid,locked=false)=>one(db,'SELECT a.*,p.name'+(isAdmin?'':',p.rut,p.address,p.insurance,p.diagnosis,p.reason,p.medications')+' FROM clinical_candidate.appointments a JOIN clinical_candidate.patients p ON p.id=a.patient_id WHERE a.id=?'+scope('a')+(locked?' FOR UPDATE OF a':''),aid,...args);
    const noExtras=(b,keys)=>must(Object.keys(b).every(k=>keys.includes(k)),400,'Campos no reconocidos');
    if(method==='GET'&&!sub&&id==='patients'){
     const records=await all(db,'SELECT '+(isAdmin?schedulingPatient:'p.*')+',pr.firstName AS professionalFirstName,pr.lastName AS professionalLastName FROM clinical_candidate.patients p JOIN professionals pr ON pr.id=p.professional_id WHERE true'+scope()+' ORDER BY p.registered_at DESC',...args);
     await audit(db,u,'clinical_lab_read','patient','list');return reply(res,200,records);
    }
    if(method==='GET'&&!sub&&id==='appointments'){
     const records=await all(db,'SELECT a.*,p.name AS patientName'+(isAdmin?'':', (SELECT notes FROM clinical_candidate.evolution_versions e WHERE e.appointment_id=a.id ORDER BY e.revision DESC LIMIT 1) AS latest_note')+' FROM clinical_candidate.appointments a JOIN clinical_candidate.patients p ON p.id=a.patient_id WHERE true'+scope('a')+' ORDER BY a.appointment_date,a.appointment_time',...args);
     await audit(db,u,'clinical_lab_read','appointment','list');return reply(res,200,records);
    }
    if(method==='GET'&&id==='reports'&&sub){
     must(!isAdmin,403,'El informe clínico corresponde al profesional tratante asignado');
     const a=await visit(sub);must(a,404,'Atención no encontrada');
     const r=await one(db,'SELECT * FROM clinical_candidate.epicrises WHERE appointment_id=?',sub);must(r,404,'Informe no encontrado');
     await audit(db,u,'clinical_lab_read','report',sub);return reply(res,200,r);
    }
    if(method==='POST'&&!sub&&id==='patients'){
     admin(u);const b=await body(req);
     noExtras(b,['name','rut','address','insurance','diagnosis','reason','medications','professionalId']);
     const patientId=randomUUID(), values=[text(b.name,140),rut(b.rut),text(b.address,300),text(b.insurance,30),text(b.diagnosis,1000),text(b.reason,2000),text(b.medications,2000)];
     must(['Fonasa','Isapre','Particular','Otra','No informada'].includes(values[3]),400,'Previsión inválida');
     const professionalId=text(b.professionalId,100);
     await transaction(db,async()=>{must(await one(db,'SELECT p.id FROM professionals p JOIN users u ON u.id=p.userId WHERE p.id=? AND u.active=1 AND u.role=? FOR UPDATE OF u',professionalId,'kinesiologo'),409,'Selecciona un profesional activo');await run(db,'INSERT INTO clinical_candidate.patients(id,name,rut,address,insurance,diagnosis,reason,medications,professional_id,registered_by) VALUES(?,?,?,?,?,?,?,?,?,?)',patientId,...values,professionalId,u.id);await audit(db,u,'clinical_lab_create','patient',patientId)});
     return reply(res,201,await patient(patientId));
    }
    if(method==='POST'&&!sub&&id==='appointments'){
     admin(u);const b=await body(req);noExtras(b,['patientId','appointmentDate','appointmentTime','duration']);
     const d=date(b.appointmentDate),tm=time(b.appointmentTime),duration=b.duration??45,[h,m]=tm.split(':').map(Number);
     must(Number.isInteger(duration)&&duration>=15&&duration<=180&&duration%15===0&&h*60+m+duration<1440,400,'Horario o duración inválidos');
     const aid=randomUUID();
     await transaction(db,async()=>{const p=await patient(text(b.patientId,100));must(p,404,'Paciente no encontrado');must(await one(db,'SELECT p.id FROM professionals p JOIN users u ON u.id=p.userId WHERE p.id=? AND u.active=1 AND u.role=? FOR UPDATE OF u',p.professional_id,'kinesiologo'),409,'Profesional no activo');await run(db,'INSERT INTO clinical_candidate.appointments(id,patient_id,professional_id,appointment_date,appointment_time,duration) VALUES(?,?,?,?,?,?)',aid,p.id,p.professional_id,d,tm,duration);await audit(db,u,'clinical_lab_schedule','appointment',aid)});
     return reply(res,201,await visit(aid));
    }
    if(method==='POST'&&id==='evolutions'&&sub){
     must(!isAdmin,403,'La evolución corresponde al kinesiólogo asignado');const b=await body(req);noExtras(b,['notes','revision']);
     const notes=text(b.notes,8000);must(Number.isInteger(b.revision)&&b.revision>=0,400,'Versión inválida');
     const result=await transaction(db,async()=>{const a=await visit(sub,true);must(a,404,'Atención no encontrada');must(a.stage!=='closed'&&a.revision===b.revision,409,'Atención cerrada o versión desactualizada');const rev=a.revision+1;await run(db,'INSERT INTO clinical_candidate.evolution_versions(appointment_id,revision,notes,author_id) VALUES(?,?,?,?)',sub,rev,notes,u.id);await run(db,"UPDATE clinical_candidate.appointments SET stage='documented',revision=? WHERE id=?",rev,sub);await audit(db,u,'clinical_lab_evolution','appointment',sub);return {revision:rev,notes}});
     return reply(res,200,result);
    }
    if(method==='POST'&&id==='reports'&&sub){
     must(!isAdmin,403,'El cierre corresponde al kinesiólogo asignado');const b=await body(req);noExtras(b,['revision']);
     must(Number.isInteger(b.revision)&&b.revision>=1,400,'Versión inválida');
     const result=await transaction(db,async()=>{const a=await visit(sub,true);must(a,404,'Atención no encontrada');must(a.stage==='documented'&&a.revision===b.revision,409,'La atención debe estar documentada y vigente');const e=await one(db,'SELECT notes,recorded_at FROM clinical_candidate.evolution_versions WHERE appointment_id=? AND revision=?',sub,a.revision);must(e,409,'Evolución faltante');const snapshot={name:a.name,rut:a.rut,address:a.address,insurance:a.insurance,diagnosis:a.diagnosis,reason:a.reason,medications:a.medications,appointmentDate:a.appointment_date,appointmentTime:a.appointment_time,notes:e.notes,recordedAt:e.recorded_at};await run(db,'INSERT INTO clinical_candidate.epicrises(appointment_id,author_id,snapshot) VALUES(?,?,?::jsonb)',sub,u.id,JSON.stringify(snapshot));await run(db,"UPDATE clinical_candidate.appointments SET stage='closed' WHERE id=?",sub);await audit(db,u,'clinical_lab_close','report',sub);return snapshot});
     return reply(res,201,result);
    }
    throw err(404,'Ruta clínica de laboratorio no disponible');
   }
   // Synthetic intake/drafts only. Neither real clinical tables nor payment services are opened.
   if(onboarding&&resource==='practice'&&!sub){
    must(['admin','kinesiologo'].includes(u.role),403,'Acceso restringido');
    let owner=u.id,professionalInfo=null;
    if(id){
     admin(u);
     const professional=await getProfessional(db,id);
     must(professional.userId,409,'El profesional aún no ha activado su cuenta');
     owner=professional.userId;
     professionalInfo={id:professional.id,firstName:professional.firstName,lastName:professional.lastName};
    }
    const snapshot=async()=>all(db,'SELECT case_no,stage,appointment_date,appointment_hour,intake,evolution_note,revision FROM practice_cases WHERE owner_id=? ORDER BY case_no',owner);
    const syntheticText=(v,max)=>{
     const value=text(v,max);
     // Basic identifier guard, NOT a guarantee that free text is anonymized.
     must(!/@|(?:\b\d{1,2}[. ]?\d{3}[. ]?\d{3}[- ]?[0-9kK]\b)|(?:\b(?:\+?56[ -]?)?9[ -]?\d{4}[ -]?\d{4}\b)/u.test(value),400,'No ingreses RUT, correos ni teléfonos reales en el texto de prueba');
     return value;
    };
    const parseIntake=(v,n)=>{
     must(v&&typeof v==='object'&&!Array.isArray(v),400,'Completa la ficha de ingreso ficticia');
     const keys=['name','address','rut','insurance','diagnosis','reason','medications'];
     must(Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k)),400,'La ficha debe contener solo los campos de prueba');
     const name=text(v.name,80),address=text(v.address,120),r=text(v.rut,15),insurance=text(v.insurance,30);
     must(/^Paciente (?:de prueba|ficticio) [0-9]{1,3}$/i.test(name),400,'Nombre ficticio: Paciente de prueba 001');
     must(/^(?:Calle|Dirección|Pasaje) (?:de prueba|ficticia|ficticio) [0-9]{1,4}$/i.test(address),400,'Dirección ficticia: Calle de prueba 123');
     must(r==='00.000.00'+n+'-0',400,'Usa exclusivamente el RUT ficticio asignado al caso');
     must(['Fonasa','Isapre','Particular','Otra','No informada'].includes(insurance),400,'Previsión inválida');
     return {name,address,rut:r,insurance,diagnosis:syntheticText(v.diagnosis,400),reason:syntheticText(v.reason,600),medications:syntheticText(v.medications,600)};
    };
    if(method==='GET')return reply(res,200,{cases:await snapshot(),professional:professionalInfo});
    if(method==='POST'){
     const b=await body(req);
     const allowed=['caseNo','action','appointmentDate','appointmentHour','intake','evolutionNote','revision','syntheticConfirmed'];
     must(Object.keys(b).every(k=>allowed.includes(k)),400,'Campos de prueba inválidos');
     must(Number.isInteger(b.caseNo)&&b.caseNo>=1&&b.caseNo<=5,400,'Caso de prueba inválido');
     must(['assign','book','intake','care','edit-care','report','payment','confirm'].includes(b.action),400,'Acción inválida');
     if(['assign','book','intake','confirm'].includes(b.action))admin(u);
     if(b.action==='assign')must(id,400,'Selecciona el profesional a cargo');
     if(id)must(['assign','book','intake','confirm'].includes(b.action),403,'Vista administrativa: asignación, agenda, ficha y confirmación de pagos');
     if(b.action!=='book')must(b.appointmentDate===undefined&&b.appointmentHour===undefined,400,'Datos de agenda no modificables');
     const intakeAction=['book','intake'].includes(b.action),noteAction=['care','edit-care'].includes(b.action);
     const hasRevision=intakeAction||noteAction||b.action==='report';
     must(intakeAction||b.intake===undefined,400,'Ficha no permitida en esta acción');
     must(noteAction||b.evolutionNote===undefined,400,'Evolución no permitida en esta acción');
     if(intakeAction||noteAction)must(b.syntheticConfirmed===true,400,'Confirma que los datos son ficticios');
     else must(b.syntheticConfirmed===undefined,400,'Confirmación no válida para esta acción');
     if(hasRevision)must(Number.isInteger(b.revision)&&b.revision>=0,400,'Actualiza los datos antes de guardar');
     else must(b.revision===undefined,400,'Revisión no permitida para esta acción');
     const intake=intakeAction?parseIntake(b.intake,b.caseNo):null;
     const note=noteAction?syntheticText(b.evolutionNote,4000):null;
     const cases=await transaction(db,async()=>{
      if(id&&['assign','book','intake'].includes(b.action))must(await one(db,'SELECT u.id FROM professionals p JOIN users u ON u.id=p.userId WHERE p.id=? AND u.id=? AND u.role=? AND u.active=1 FOR UPDATE OF u',id,owner,'kinesiologo'),409,'El profesional debe estar activo');
      if(b.action==='assign'){
       await run(db,'INSERT INTO practice_cases(owner_id,case_no,stage,appointment_date,appointment_hour) VALUES(?,?,0,NULL,NULL)',owner,b.caseNo);
      }else if(b.action==='book'){
       const d=date(b.appointmentDate),h=b.appointmentHour;
       must(Number.isInteger(h)&&h>=8&&h<=18,400,'Hora de prueba inválida');
       must((await run(db,'UPDATE practice_cases SET stage=1,appointment_date=?,appointment_hour=?,intake=?::jsonb,revision=revision+1 WHERE owner_id=? AND case_no=? AND stage=0 AND revision=?',d,h,JSON.stringify(intake),owner,b.caseNo,b.revision)).changes===1,409,'Debe existir un paciente asignado sin cita; actualiza los datos');
      }else if(b.action==='intake'){
       must((await run(db,'UPDATE practice_cases SET intake=?::jsonb,revision=revision+1 WHERE owner_id=? AND case_no=? AND stage IN (1,2) AND revision=?',JSON.stringify(intake),owner,b.caseNo,b.revision)).changes===1,409,'Ficha cerrada o modificada; actualiza los datos');
      }else if(noteAction){
       const expected=b.action==='care'?1:2;
       must((await run(db,'UPDATE practice_cases SET evolution_note=?,stage=2,revision=revision+1 WHERE owner_id=? AND case_no=? AND stage=? AND revision=?',note,owner,b.caseNo,expected,b.revision)).changes===1,409,'Evolución cerrada o modificada; actualiza antes de continuar');
      }else if(b.action==='report'){
       must((await run(db,'UPDATE practice_cases SET stage=3,revision=revision+1 WHERE owner_id=? AND case_no=? AND stage=2 AND evolution_note IS NOT NULL AND revision=?',owner,b.caseNo,b.revision)).changes===1,409,'Guarda la evolución antes de cerrar el informe; si cambió, actualiza');
      }else{
       const expected={payment:3,confirm:4}[b.action];
       must((await run(db,'UPDATE practice_cases SET stage=?,revision=revision+1 WHERE owner_id=? AND case_no=? AND stage=?',expected+1,owner,b.caseNo,expected)).changes===1,409,'Estado de prueba cambió; actualiza antes de continuar');
      }
      await audit(db,u,'practice_'+b.action,'practice_case',owner+':'+b.caseNo);
      return snapshot();
     });
     return reply(res,200,{cases,professional:professionalInfo});
    }
    throw err(405,'Método no permitido');
   }
   if(onboarding)must(resource==='professionals'&&sub!=='patients',403,'La habilitación clínica sigue pendiente; solo incorporación profesional');
   if(resource==='patients'){
    if(method==='GET'&&(!id||id==='search')){await audit(db,u,'read','patients','list');return reply(res,200,filter(await patientRows(db,u),url.searchParams.get('query')))}
    admin(u);
    if(method==='POST'&&!id){const v=demoPatient(patientValues(await body(req)));const pid=randomUUID();await transaction(db,async()=>{await run(db,'INSERT INTO patients(id,rut,firstName,lastName,birthDate,phone,address,city,state,postalCode) VALUES(?,?,?,?,?,?,?,?,?,?)',pid,...Object.values(v));await audit(db,u,'create','patient',pid)});return reply(res,201,await getPatient(db,u,pid))}
    if(id&&method==='PUT'&&!sub){const old=await getPatient(db,u,id),v=demoPatient(patientValues({...old,...await body(req)}));must(v.rut===old.rut,409,'El RUT no se modifica');await transaction(db,async()=>{await run(db,'UPDATE patients SET firstName=?,lastName=?,birthDate=?,phone=?,address=?,city=?,state=?,postalCode=? WHERE id=?',v.firstName,v.lastName,v.birthDate,v.phone,v.address,v.city,v.state,v.postalCode,id);await audit(db,u,'update','patient',id)});return reply(res,200,await getPatient(db,u,id))}
    if(id&&method==='DELETE'&&!sub){await transaction(db,async()=>{const p=await one(db,'SELECT * FROM patients WHERE id=? AND archived=0 FOR UPDATE',id);must(p,404,'Paciente no encontrado');must(!await one(db,"SELECT 1 FROM appointments WHERE patientId=? AND status='scheduled'",id),409,'Hay citas activas');await run(db,'UPDATE patients SET archived=1 WHERE id=?',id);await audit(db,u,'archive','patient',id)});return reply(res,204,null)}
   }
   if(resource==='professionals'){
    if(method==='GET'&&(!id||id==='search'))return reply(res,200,filter(await professionalRows(db,u,onboarding),url.searchParams.get('query')));
    if(method==='GET'&&id&&sub==='patients'){must(u.role==='admin'||await professionalFor(db,u)===id,403,'Acceso restringido');const year=url.searchParams.get('year'),month=url.searchParams.get('month');must(/^\d{4}$/.test(year??'')&&/^(0?[1-9]|1[0-2])$/.test(month??''),400,'Período inválido');const prefix=year+'-'+month.padStart(2,'0')+'-%';await audit(db,u,'read','professional_patients',id);return reply(res,200,{patients:await all(db,'SELECT p.*, a.id appointmentId, p.firstName patientFirstName, p.lastName patientLastName, p.phone patientPhone, p.city patientCity,p.state patientState,a.appointmentDate,a.appointmentTime,a.reason FROM patients p JOIN appointments a ON p.id=a.patientId WHERE p.archived=0 AND a.professionalId=? AND a.appointmentDate::text LIKE ? ORDER BY a.appointmentDate,a.appointmentTime',id,prefix)})}
    admin(u);
    if(method==='POST'&&!id){const b=await body(req),v=demoProfessional(professionalValues(b)),prid=randomUUID();must(b.invite===undefined||typeof b.invite==='boolean',400,'invite debe ser booleano');const token=b.invite?randomBytes(32).toString('base64url'):null;await transaction(db,async()=>{must(!await one(db,'SELECT 1 FROM users WHERE email=?',v.correo),409,'Ya existe una cuenta con ese correo');await run(db,'INSERT INTO professionals(id,firstName,lastName,rut,correo,telefono,direccion,role) VALUES(?,?,?,?,?,?,?,?)',prid,...Object.values(v));await audit(db,u,'create','professional',prid);if(token){await inviteBudget();await run(db,"UPDATE professionals SET inviteHash=?,inviteExpiresAt=now()+interval '24 hours' WHERE id=?",tokenHash(token),prid);await audit(db,u,'issue_invitation','professional',prid)}});const professional=await getProfessional(db,prid);return reply(res,201,{...professional,accountStatus:token?'invited':'unlinked',...(token?{invitation:await finishInvite(prid,v.correo,token)}:{})})}
    if(method==='POST'&&id&&sub==='invitation'){
      const token=randomBytes(32).toString('base64url');const recipient=await transaction(db,async()=>{const pr=await one(db,'SELECT id,userId,correo FROM professionals WHERE id=? FOR UPDATE',id);must(pr,404,'Profesional no encontrado');must(!pr.userId,409,'Cuenta ya vinculada');if(onboarding){await inviteBudget();await run(db,'UPDATE professionals SET inviteDelivery=NULL WHERE id=?',id)}await run(db,"UPDATE professionals SET inviteHash=?,inviteExpiresAt=now()+interval '24 hours' WHERE id=?",tokenHash(token),id);await audit(db,u,'issue_invitation','professional',id);return pr.correo});return reply(res,201,await finishInvite(id,recipient,token));
    }
    if(method==='POST'&&id&&sub==='account'){must(allowLegacyFixtures,403,'Usa una invitación privada');const b=await body(req);const user=await transaction(db,async()=>{const pr=await one(db,'SELECT * FROM professionals WHERE id=? FOR UPDATE',id);must(pr,404,'Profesional no encontrado');must(!pr.userId,409,'Cuenta ya vinculada');const user=await createUser(db,{firstName:pr.firstName,lastName:pr.lastName,email:pr.correo,password:b.password},pr.role);await run(db,'UPDATE professionals SET userId=?,inviteHash=NULL,inviteExpiresAt=NULL WHERE id=?',user.id,id);await audit(db,u,'provision','professional',id);return user});return reply(res,201,{user})}
    if(method==='PUT'&&id&&!sub){const b=await body(req);await transaction(db,async()=>{const old=await one(db,'SELECT id,userId,firstName,lastName,rut,correo,telefono,direccion,role FROM professionals WHERE id=? FOR UPDATE',id);must(old,404,'Profesional no encontrado');const v=demoProfessional(professionalValues({...old,...b}));must(v.rut===old.rut&&(!old.userId||(v.role===old.role&&v.correo===old.correo)),409,'Identidad o rol vinculado no modificable');if(onboarding)await run(db,'UPDATE professionals SET inviteDelivery=NULL WHERE id=?',id);await run(db,'UPDATE professionals SET firstName=?,lastName=?,correo=?,telefono=?,direccion=?,role=?,inviteHash=NULL,inviteExpiresAt=NULL WHERE id=?',v.firstName,v.lastName,v.correo,v.telefono,v.direccion,v.role,id);await audit(db,u,'update','professional',id)});return reply(res,200,await getProfessional(db,id))}
    if(method==='PUT'&&id&&sub==='access'){const b=await body(req);must(typeof b.active==='boolean',400,'active debe ser booleano');await transaction(db,async()=>{const pr=await getProfessional(db,id);must(pr.userId,409,'Cuenta no vinculada');await run(db,'UPDATE users SET active=? WHERE id=?',b.active?1:0,pr.userId);if(!b.active)await run(db,'UPDATE sessions SET revokedAt=now() WHERE userId=? AND revokedAt IS NULL',pr.userId);await audit(db,u,b.active?'activate':'suspend','professional',id)});return reply(res,200,{active:b.active})}
    if(method==='DELETE'&&id&&!sub)throw err(409,'La eliminación de profesionales requiere un flujo de suspensión');
   }
   if(resource==='patient-professional'){
    if(method==='GET'&&id==='professional'&&sub&&extra==='patients'){must(u.role==='admin'||await professionalFor(db,u)===sub,403,'Acceso restringido');await audit(db,u,'read','assigned_patients',sub);return reply(res,200,await all(db,'SELECT p.*, p.id patientId FROM patients p JOIN assignments a ON p.id=a.patientId WHERE a.professionalId=? AND p.archived=0',sub))}
    if(method==='GET'&&id==='patient'&&sub&&extra==='professionals'){await getPatient(db,u,sub);await audit(db,u,'read','assigned_professionals',sub);const sql='SELECT a.professionalId, pr.firstName, pr.lastName, pr.role rol, pr.role,pr.correo FROM assignments a JOIN professionals pr ON a.professionalId=pr.id WHERE a.patientId=?';return reply(res,200,u.role==='admin'?await all(db,sql,sub):await all(db,sql+' AND a.professionalId=?',sub,await professionalFor(db,u)??''))}
    admin(u);
    if(method==='POST'&&id==='assign'){const b=await body(req),pid=text(b.patientId,100),prid=text(b.professionalId,100);await getPatient(db,u,pid);await getProfessional(db,prid);await transaction(db,async()=>{await run(db,'INSERT INTO assignments(patientId,professionalId) VALUES(?,?)',pid,prid);await audit(db,u,'assign','patient',pid)});return reply(res,201,{patientId:pid,professionalId:prid})}
    if(method==='DELETE'&&id==='patient'&&sub&&extra==='professional'&&parts[5]){await transaction(db,async()=>{must((await run(db,'DELETE FROM assignments WHERE patientId=? AND professionalId=?',sub,parts[5])).changes===1,404,'Asignación no encontrada');await audit(db,u,'unassign','patient',sub)});return reply(res,204,null)}
   }
   if(resource==='reports'){
    if(method==='GET'&&id&&sub==='pdf'&&!extra){
      const r=await selectRecord(db,'reports',id);must(r&&(u.role==='admin'||r.professionalId===await professionalFor(db,u)),404,'Informe no encontrado');await ensurePair(db,u,r.patientId,r.professionalId);must(r.status==='final'&&r.reportSnapshot,409,'Solo informes finalizados');
      const pdf=await renderClinicalPdf(r);await audit(db,u,'download_pdf','report',id);
      res.writeHead(200,{'Content-Type':'application/pdf','Content-Disposition':'attachment; filename="informe-kine-total-'+r.id+'.pdf"','Content-Length':pdf.length,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});return res.end(pdf);
    }
    if(method==='GET'&&!id){
      const data=await recordRows(db,u,'reports',null);await audit(db,u,'read','reports','list');return reply(res,200,data);
    }
    if(method==='POST'&&!id){
      must(u.role==='kinesiologo',403,'Solo el kinesiólogo asignado puede elaborar informes');const b=await body(req),pid=text(b.patientId,100),prid=await professionalFor(db,u);must(prid&&(!b.professionalId||b.professionalId===prid),403,'Profesional no autorizado');const v=reportValues(b),rid=randomUUID();await transaction(db,async()=>{await ensurePair(db,u,pid,prid);await run(db,'INSERT INTO reports(id,patientId,professionalId,reportName,reportType,startDate,endDate,description) VALUES(?,?,?,?,?,?,?,?)',rid,pid,prid,...Object.values(v));await audit(db,u,'create','report',rid)});return reply(res,201,await selectRecord(db,'reports',rid));
    }
    if(method==='PUT'&&id&&!sub){
      must(u.role==='kinesiologo',403,'Solo el kinesiólogo asignado puede modificar informes');const b=await body(req);const result=await transaction(db,async()=>{const old=await selectRecord(db,'reports',id,true);must(old&&old.professionalId===await professionalFor(db,u),404,'Informe no encontrado');await ensurePair(db,u,old.patientId,old.professionalId);must(old.status==='draft',409,'Informe finalizado');must(!b.patientId||b.patientId===old.patientId,409,'Paciente no modificable');must(!b.professionalId||b.professionalId===old.professionalId,409,'Autor no modificable');const v=reportValues({...old,...b});const status=b.status??'draft';must(['draft','final'].includes(status),400,'Estado inválido');await run(db,"UPDATE reports SET reportName=?,reportType=?,startDate=?,endDate=?,description=?,status=?,finalizedAt=CASE WHEN ?='final' THEN now() ELSE NULL END,reportSnapshot=CASE WHEN ?='final' THEN ?::jsonb ELSE NULL END WHERE id=?",...Object.values(v),status,status,status,JSON.stringify({patient:old.patientFirstName+' '+old.patientLastName,professional:old.professionalFirstName+' '+old.professionalLastName,professionalRut:old.professionalRut}),id);await audit(db,u,status==='final'?'finalize':'update','report',id);return selectRecord(db,'reports',id)});return reply(res,200,result);
    }
    if(method==='DELETE'&&id&&!sub)throw err(409,'Los informes clínicos no se eliminan');
   }
   if(resource==='appointments'&&id&&['care','payment'].includes(sub)&&!extra){
    const getVisit=async locked=>{const r=await selectRecord(db,'appointments',id,locked);must(r&&(u.role==='admin'||r.professionalId===await professionalFor(db,u)),404,'Atención no encontrada');await ensurePair(db,u,r.patientId,r.professionalId);return r};
    const readCare=()=>one(db,'SELECT * FROM evolutions WHERE appointmentId=?',id);
    const readPayment=()=>one(db,'SELECT * FROM payments WHERE appointmentId=?',id);
    if(method==='GET'&&sub==='care'){
      const a=await getVisit(false);const clinical=await readCare();const payment=u.role==='admin'?await readPayment():undefined;await audit(db,u,'read','care',id);return reply(res,200,{appointment:a,clinical:clinical??null,...(u.role==='admin'?{payment:payment??null}:{})});
    }
    if(method==='POST'&&sub==='care'){
      must(roles.includes(u.role),403,'Solo el profesional asignado registra la atención');const b=await body(req);
      const v={notes:text(b.notes,10000),treatmentPerformed:text(b.treatmentPerformed,10000),followupPlan:text(b.followupPlan,4000,false)};
      const result=await transaction(db,async()=>{const a=await getVisit(true);must(a.status!=='cancelled',409,'Atención cancelada');must(!b.patientId||b.patientId===a.patientId,409,'Paciente no modificable');must(!b.professionalId||b.professionalId===a.professionalId,409,'Profesional no modificable');const old=await readCare();
        if(old){must(old.notes===v.notes&&old.treatmentPerformed===v.treatmentPerformed&&old.followupPlan===v.followupPlan,409,'Atención ya documentada; registro inmutable');return {created:false,clinical:old}}
        const eid=randomUUID();await run(db,"INSERT INTO evolutions(id,patientId,professionalId,evolutionDate,notes,status,appointmentId,treatmentPerformed,followupPlan,recordedAt) VALUES(?,?,?,?,?,'completed',?,?,?,now())",eid,a.patientId,a.professionalId,a.appointmentDate,v.notes,id,v.treatmentPerformed,v.followupPlan);
        if(a.status==='scheduled')await run(db,"UPDATE appointments SET status='completed' WHERE id=?",id);
        await audit(db,u,'record_care','appointment',id);await audit(db,u,'create_linked','evolution',eid);return {created:true,clinical:await readCare()};
      });return reply(res,result.created?201:200,{clinical:result.clinical,status:'completed'});
    }
    if(method==='POST'&&sub==='payment'){
      admin(u);const b=await body(req);const v=meta.payments.parse({...b,status:'pending'});must(b.status===undefined||b.status==='pending',400,'Primero registrar pago pendiente');
      const result=await transaction(db,async()=>{const a=await getVisit(true);must(a.status==='completed'&&await readCare(),409,'Primero documentar y completar la atención');must(!b.patientId||b.patientId===a.patientId,409,'Paciente no modificable');must(!b.professionalId||b.professionalId===a.professionalId,409,'Profesional no modificable');const old=await readPayment();if(old){must(old.amount===v.amount&&old.paymentMethod===v.paymentMethod&&old.description===v.description,409,'Pago ya registrado para esta atención');return {created:false,payment:old}}
        const rid=randomUUID();await run(db,"INSERT INTO payments(id,patientId,professionalId,amount,status,paymentMethod,description,paymentDate,appointmentId) VALUES(?,?,?,?,'pending',?,?,NULL,?)",rid,a.patientId,a.professionalId,v.amount,v.paymentMethod,v.description,id);await audit(db,u,'create_linked','payment',rid);return {created:true,payment:await readPayment()};
      });return reply(res,result.created?201:200,{payment:result.payment});
    }
   }
   if(Object.hasOwn(meta,resource)){
    const m=meta[resource];
    if(method==='GET'&&(!id||(id==='patient'&&sub))){const data=await recordRows(db,u,resource,id==='patient'?sub:null);await audit(db,u,'read',resource,id==='patient'?sub:'list');return reply(res,200,data)}
    if(resource==='payments')admin(u);
    if(method==='POST'&&!id){if(['evolutions','payments'].includes(resource))must(allowLegacyFixtures,409,'Registra desde la ficha de atención');const b=await body(req),pid=text(b.patientId,100),prid=text(b.professionalId,100),v=m.parse(b);must(m.states.includes(v.status),400,'Estado inválido');if(resource==='appointments')must(v.status==='scheduled',400,'La cita debe comenzar agendada');must(!b.appointmentId,400,'Usa el flujo de atención para vincular registros');
      const rid=randomUUID();await transaction(db,async()=>{must(await one(db,'SELECT id FROM patients WHERE id=? AND archived=0 FOR UPDATE',pid),404,'Paciente no encontrado');if(resource==='appointments'&&u.role==='admin'){await getPatient(db,u,pid);await getProfessional(db,prid);const result=await run(db,'INSERT INTO assignments(patientId,professionalId) VALUES(?,?) ON CONFLICT DO NOTHING',pid,prid);if(result.changes)await audit(db,u,'assign','patient',pid)}await ensurePair(db,u,pid,prid);await run(db,'INSERT INTO '+resource+'(id,patientId,professionalId,'+m.fields.join(',')+') VALUES('+Array(m.fields.length+3).fill('?').join(',')+')',rid,pid,prid,...m.fields.map(k=>v[k]));await audit(db,u,'create',resource,rid)});return reply(res,201,await selectRecord(db,resource,rid))}
    if(id&&method==='PUT'&&!sub){const b=await body(req);
      const updated=await transaction(db,async()=>{const old=await selectRecord(db,resource,id,true);must(old,404,'Registro no encontrado');await ensurePair(db,u,old.patientId,old.professionalId);must(!b.patientId||b.patientId===old.patientId,409,'Paciente no modificable');must(!b.professionalId||b.professionalId===old.professionalId,409,'Profesional no modificable');must(!b.appointmentId||b.appointmentId===old.appointmentId,409,'Atención no modificable');if(resource==='evolutions')must(allowLegacyFixtures&&!old.appointmentId,409,'Registro clínico inmutable');if(resource==='appointments')must(b.status!=='completed',409,'Completa la atención con evolución y tratamiento');must(!((resource==='payments'||resource==='appointments')&&old.status!=='pending'&&old.status!=='scheduled'),409,'Registro finalizado');const v=m.parse({...old,...b});must(m.states.includes(v.status),400,'Estado inválido');if(resource==='payments'&&old.appointmentId)must(v.amount===old.amount&&v.paymentMethod===old.paymentMethod&&v.description===old.description,409,'Pago vinculado: solo cambio de estado');if(resource==='appointments'&&v.status!=='scheduled')must(v.appointmentDate===old.appointmentDate&&v.appointmentTime===old.appointmentTime&&v.durationMinutes===old.durationMinutes&&v.reason===old.reason,409,'Cierre no permite cambiar detalles');await run(db,'UPDATE '+resource+' SET '+m.fields.map(k=>k+'=?').join(',')+' WHERE id=?',...m.fields.map(k=>v[k]),id);await audit(db,u,'update',resource,id);return await selectRecord(db,resource,id)});return reply(res,200,updated)}
    if(id&&method==='DELETE'&&!sub){const old=await selectRecord(db,resource,id);must(old,404,'Registro no encontrado');await ensurePair(db,u,old.patientId,old.professionalId);throw err(409,'No se eliminan registros clínicos o financieros: se conserva trazabilidad')}
   }
   if(['configurations','categories','treatments','messages'].includes(resource)||(resource==='appointments'&&sub==='gps'))throw err(501,'Módulo pendiente de implementación en laboratorio');
   throw err(404,'Ruta no disponible');
  }catch(e){if(e.status)return reply(res,e.status,{mensaje:e.message});if(['23505','23503','23514','23P01','40001','40P01'].includes(e.code))return reply(res,409,{mensaje:'Conflicto de integridad de datos'});return reply(res,500,{mensaje:'Error interno; revisar el entorno de pruebas'})}
 }));
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 const db=await openDb();
 const server=createServer({db,origin:process.env.FRONTEND_ORIGIN??'http://127.0.0.1:3000',secureCookies:process.env.LAB_INSECURE_COOKIE!=='1'});
 server.listen(Number(process.env.PORT??3002),'127.0.0.1',()=>console.log('Kine Total PostgreSQL lab listening on loopback'));
 process.on('SIGTERM',()=>server.close(()=>db.end()));
}
