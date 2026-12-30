import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { createHmac, randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import { fileURLToPath } from 'node:url';
const roles=['medico','kinesiologo','enfermera','quiropractico'];
const schema=readFileSync(new URL('./schema.sql',import.meta.url),'utf8');
export const openDb=(path)=>{const db=new DatabaseSync(path);db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL;');db.exec(schema);return db};
const err=(status,mensaje)=>Object.assign(new Error(mensaje),{status});
const must=(ok,status,msg)=>{if(!ok)throw err(status,msg)};
const text=(v,max=200,required=true)=>{must(typeof v==='string' || (!required&&v==null),400,'Campo inválido');const s=(v??'').trim();must(s.length<=max&&(!required||s.length>0),400,'Campo obligatorio o demasiado largo');return s};
const email=(v)=>{let s=text(v,254).toLowerCase();must(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s),400,'Correo inválido');return s};
const pass=(v)=>{must(typeof v==='string'&&v.length>=12&&v.length<=128,400,'Contraseña: entre 12 y 128 caracteres');return v};
const date=(v)=>{let s=text(v,10);must(/^\d{4}-\d{2}-\d{2}$/.test(s)&&!Number.isNaN(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s,400,'Fecha inválida');return s};
const time=(v)=>{const s=text(v,8);must(/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(s),400,'Hora inválida');return s.slice(0,5)};
const rut=(v)=>{const s=text(v,15).replace(/[.\-\s]/g,'').toUpperCase();must(/^\d{7,8}[0-9K]$/.test(s),400,'RUT inválido');let sum=0,m=2;for(let i=s.length-2;i>=0;i--){sum+=Number(s[i])*m;m=m===7?2:m+1}const dv=11-sum%11;must(s.at(-1)===(dv===11?'0':dv===10?'K':String(dv)),400,'RUT inválido');return s.slice(0,-1)+'-'+s.at(-1)};
const hash=(p)=>{const salt=randomBytes(16).toString('hex');return salt+':'+scryptSync(p,salt,64).toString('hex')};
const equals=(a,b)=>{if(typeof a!=='string'||typeof b!=='string')return false;const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&timingSafeEqual(x,y)};
const verifyPass=(p,h)=>{const [salt,digest]=h.split(':');return equals(scryptSync(p,salt,64).toString('hex'),digest)};
const safeUser=({passwordHash,...u})=>u;
export function createUser(db,data,role='admin'){
 must(role==='admin'||roles.includes(role),400,'Rol inválido');const user={id:randomUUID(),firstName:text(data.firstName),lastName:text(data.lastName),email:email(data.email),passwordHash:hash(pass(data.password)),role};
 db.prepare('INSERT INTO users(id,firstName,lastName,email,passwordHash,role) VALUES(?,?,?,?,?,?)').run(...Object.values(user));return safeUser(user);
}
const one=(db,sql,...params)=>db.prepare(sql).get(...params);
const all=(db,sql,...params)=>db.prepare(sql).all(...params);
const run=(db,sql,...params)=>db.prepare(sql).run(...params);
const transaction=(db,fn)=>{db.exec('BEGIN IMMEDIATE');try{const r=fn();db.exec('COMMIT');return r}catch(e){db.exec('ROLLBACK');throw e}};
const audit=(db,u,action,type,id)=>run(db,'INSERT INTO audit_events(actorId,action,entityType,entityId) VALUES(?,?,?,?)',u.id,action,type,id);
const b64=(value)=>Buffer.from(JSON.stringify(value)).toString('base64url');
const jwt=(u,secret)=>{const h=b64({alg:'HS256',typ:'JWT'}),p=b64({sub:u.id,exp:Math.floor(Date.now()/1000)+3600}),sig=createHmac('sha256',secret).update(h+'.'+p).digest('base64url');return h+'.'+p+'.'+sig};
const authenticate=(req,db,secret)=>{try{const raw=req.headers.authorization||'';must(raw.startsWith('Bearer '),401,'Sesión requerida');const t=raw.slice(7).split('.');must(t.length===3,401,'Sesión inválida');const [h,p,s]=t;must(equals(s,createHmac('sha256',secret).update(h+'.'+p).digest('base64url')),401,'Sesión inválida');const header=JSON.parse(Buffer.from(h,'base64url')),claims=JSON.parse(Buffer.from(p,'base64url'));must(header.alg==='HS256'&&typeof claims.exp==='number'&&claims.exp>Date.now()/1000&&typeof claims.sub==='string',401,'Sesión vencida');const user=one(db,'SELECT id,firstName,lastName,email,role,active FROM users WHERE id=? AND active=1',claims.sub);must(user,401,'Sesión inválida');return user}catch{throw err(401,'Sesión inválida o vencida')}};
const admin=(u)=>must(u.role==='admin',403,'Acceso restringido');
const professionalFor=(db,u)=>one(db,'SELECT id FROM professionals WHERE userId=?',u.id)?.id;
const assigned=(db,u,patientId)=>u.role==='admin'||!!one(db,'SELECT 1 FROM assignments WHERE patientId=? AND professionalId=?',patientId,professionalFor(db,u)??'');
const getPatient=(db,u,id)=>{const row=one(db,'SELECT * FROM patients WHERE id=? AND archived=0',id);must(row&&assigned(db,u,id),404,'Paciente no encontrado');return row};
const getProfessional=(db,id)=>{const row=one(db,'SELECT * FROM professionals WHERE id=?',id);must(row,404,'Profesional no encontrado');return row};
const ensurePair=(db,u,pid,prid)=>{getPatient(db,u,pid);getProfessional(db,prid);must(u.role==='admin'||professionalFor(db,u)===prid,403,'Profesional no autorizado');must(one(db,'SELECT 1 FROM assignments WHERE patientId=? AND professionalId=?',pid,prid),409,'Paciente no asignado a ese profesional')};
const patientRows=(db,u)=>u.role==='admin'?all(db,'SELECT * FROM patients WHERE archived=0 ORDER BY lastName,firstName'):all(db,'SELECT p.* FROM patients p JOIN assignments a ON a.patientId=p.id WHERE p.archived=0 AND a.professionalId=? ORDER BY p.lastName,p.firstName',professionalFor(db,u)??'');
const professionalRows=(db,u)=>u.role==='admin'?all(db,'SELECT * FROM professionals ORDER BY lastName,firstName'):all(db,'SELECT * FROM professionals WHERE userId=?',u.id);
const normalize=(v)=>String(v??'').normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase();
const filter=(rows,q)=>!q?rows:rows.filter(r=>normalize([r.firstName,r.lastName,r.rut].join(' ')).includes(normalize(q)));
const patientValues=(b)=>{const birthDate=date(b.birthDate);must(typeof b.phone==='string'&&/^\d{9}$/.test(b.phone),400,'Teléfono inválido: 9 dígitos');must(birthDate<=new Date().toISOString().slice(0,10),400,'Fecha de nacimiento futura');return {rut:rut(b.rut),firstName:text(b.firstName),lastName:text(b.lastName),birthDate,phone:text(b.phone,30,false),address:text(b.address,300,false),city:text(b.city,100,false),state:text(b.state??b.comuna,100,false),postalCode:text(b.postalCode,20,false)}};
const professionalValues=(b)=>{must(roles.includes(b.role),400,'Rol profesional inválido');return {firstName:text(b.firstName),lastName:text(b.lastName),rut:rut(b.rut),correo:email(b.correo),telefono:text(b.telefono,30,false),direccion:text(b.direccion,300,false),role:b.role}};
const meta={
 appointments:{fields:['appointmentDate','appointmentTime','reason','status'], parse:b=>({appointmentDate:date(b.appointmentDate),appointmentTime:time(b.appointmentTime),reason:text(b.reason,500,false),status:b.status??'scheduled'}),states:['scheduled','completed','cancelled']},
 evolutions:{fields:['evolutionDate','notes','status'],parse:b=>({evolutionDate:date(b.evolutionDate),notes:text(b.notes,10000),status:b.status??'active'}),states:['active','review','completed']},
 payments:{fields:['amount','status','paymentMethod','description','paymentDate'],parse:b=>{const amount=typeof b.amount==='string'&&/^\d+$/.test(b.amount)?Number(b.amount):b.amount;must(Number.isSafeInteger(amount)&&amount>0&&amount<=1000000000,400,'Monto CLP inválido');must(['credit_card','cash','transfer'].includes(b.paymentMethod),400,'Medio de pago inválido');return {amount,status:b.status??'pending',paymentMethod:b.paymentMethod,description:text(b.description,500,false),paymentDate:b.status==='paid'?(b.paymentDate?date(b.paymentDate):new Date().toISOString().slice(0,10)):null}},states:['pending','paid','cancelled']}
};
const selectRecord=(db,kind,id)=>one(db,'SELECT r.*, p.firstName patientFirstName, p.firstName patientName,p.lastName patientLastName,pr.firstName professionalFirstName,pr.lastName professionalLastName,pr.role professionalRole,pr.rut professionalRut FROM '+kind+' r JOIN patients p ON p.id=r.patientId JOIN professionals pr ON pr.id=r.professionalId WHERE r.id=?',id);
const recordRows=(db,u,k,pid)=>{const sql='SELECT r.*,p.firstName patientFirstName,p.firstName patientName,p.lastName patientLastName,pr.firstName professionalFirstName,pr.lastName professionalLastName,pr.role professionalRole,pr.rut professionalRut FROM '+k+' r JOIN patients p ON p.id=r.patientId JOIN professionals pr ON pr.id=r.professionalId WHERE p.archived=0';const params=[];let where='';if(u.role!=='admin'){where+=' AND r.professionalId=?';params.push(professionalFor(db,u)??'')}if(pid){getPatient(db,u,pid);where+=' AND r.patientId=?';params.push(pid)}return all(db,sql+where+' ORDER BY r.id',...params)};
async function body(req){const chunks=[];let size=0;for await(const chunk of req){size+=chunk.length;must(size<=65536,413,'Solicitud demasiado grande');chunks.push(chunk)}try{const v=JSON.parse(Buffer.concat(chunks).toString()||'{}');must(v&&typeof v==='object'&&!Array.isArray(v),400,'Solicitud inválida');return v}catch{throw err(400,'JSON inválido')}}
function reply(res,status,data){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(status===204?'':JSON.stringify(data))}
export function createServer({db,secret,origin='http://127.0.0.1:3000'}){
 must(typeof secret==='string'&&secret.length>=32,500,'Debe configurar JWT_SECRET (32+ caracteres)');
 const attempts=new Map();const dummy=hash('not-a-real-password');
 return http.createServer(async(req,res)=>{
  try{
   if(req.headers.origin){must(req.headers.origin===origin,403,'Origen no autorizado');res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Vary','Origin');res.setHeader('Access-Control-Allow-Methods','GET,POST,PUT,DELETE,OPTIONS');res.setHeader('Access-Control-Allow-Headers','Authorization,Content-Type')}
   if(req.method==='OPTIONS')return reply(res,204,null);
   const url=new URL(req.url,'http://localhost'),parts=url.pathname.split('/').filter(Boolean);must(parts[0]==='api',404,'Ruta no encontrada');const [,resource,id,sub,extra]=parts;const method=req.method;
   if(resource==='health'&&method==='GET'&&!id){one(db,'SELECT 1');return reply(res,200,{status:'ok'})}
   if(resource==='auth'&&id==='login'&&method==='POST'){
    const b=await body(req),e=email(b.email);const k=req.socket.remoteAddress??'local',now=Date.now();
    for(const [key,a] of attempts)if(now-a.since>60000)attempts.delete(key);
    const a=attempts.get(k)??{count:0,since:now};must(a.count<12,429,'Demasiados intentos; espera un minuto');
    a.count++;attempts.set(k,a);const user=one(db,'SELECT * FROM users WHERE email=? AND active=1',e);
    const password=typeof b.password==='string'&&b.password.length<=128?b.password:'';
    must(verifyPass(password,user?.passwordHash??dummy)&&user,401,'Credenciales inválidas');attempts.delete(k);
    return reply(res,200,{token:jwt(user,secret),user:safeUser(user)});
   }
   if(resource==='auth'&&id==='register'&&method==='POST')throw err(403,'Registro público deshabilitado; solicite acceso al administrador');
   const u=authenticate(req,db,secret);
   if(resource==='auth'&&id==='profile'&&method==='GET')return reply(res,200,{user:u});
   if(resource==='patients'){
    if(method==='GET'&&(!id||id==='search'))return reply(res,200,filter(patientRows(db,u),url.searchParams.get('query')));
    admin(u);
    if(method==='POST'&&!id){const v=patientValues(await body(req));const pid=randomUUID();transaction(db,()=>{run(db,'INSERT INTO patients(id,rut,firstName,lastName,birthDate,phone,address,city,state,postalCode) VALUES(?,?,?,?,?,?,?,?,?,?)',pid,...Object.values(v));audit(db,u,'create','patient',pid)});return reply(res,201,getPatient(db,u,pid))}
    if(id&&method==='PUT'&&!sub){const old=getPatient(db,u,id),v=patientValues({...old,...await body(req)});must(v.rut===old.rut,409,'El RUT no se modifica');transaction(db,()=>{run(db,'UPDATE patients SET firstName=?,lastName=?,birthDate=?,phone=?,address=?,city=?,state=?,postalCode=? WHERE id=?',v.firstName,v.lastName,v.birthDate,v.phone,v.address,v.city,v.state,v.postalCode,id);audit(db,u,'update','patient',id)});return reply(res,200,getPatient(db,u,id))}
    if(id&&method==='DELETE'&&!sub){getPatient(db,u,id);must(!one(db,"SELECT 1 FROM appointments WHERE patientId=? AND status='scheduled'",id),409,'Hay citas activas');transaction(db,()=>{run(db,'UPDATE patients SET archived=1 WHERE id=?',id);audit(db,u,'archive','patient',id)});return reply(res,204,null)}
   }
   if(resource==='professionals'){
    if(method==='GET'&&(!id||id==='search'))return reply(res,200,filter(professionalRows(db,u),url.searchParams.get('query')));
    if(method==='GET'&&id&&sub==='patients'){must(u.role==='admin'||professionalFor(db,u)===id,403,'Acceso restringido');const year=url.searchParams.get('year'),month=url.searchParams.get('month');must(/^\d{4}$/.test(year??'')&&/^(0?[1-9]|1[0-2])$/.test(month??''),400,'Período inválido');const prefix=year+'-'+month.padStart(2,'0')+'-%';return reply(res,200,all(db,'SELECT DISTINCT p.* FROM patients p JOIN appointments a ON p.id=a.patientId WHERE p.archived=0 AND a.professionalId=? AND a.appointmentDate LIKE ?',id,prefix))}
    admin(u);
    if(method==='POST'&&!id){const v=professionalValues(await body(req)),prid=randomUUID();transaction(db,()=>{run(db,'INSERT INTO professionals(id,firstName,lastName,rut,correo,telefono,direccion,role) VALUES(?,?,?,?,?,?,?,?)',prid,...Object.values(v));audit(db,u,'create','professional',prid)});return reply(res,201,getProfessional(db,prid))}
    if(method==='POST'&&id&&sub==='account'){const pr=getProfessional(db,id),b=await body(req);must(!pr.userId,409,'Cuenta ya vinculada');const user=transaction(db,()=>{const user=createUser(db,{firstName:pr.firstName,lastName:pr.lastName,email:pr.correo,password:b.password},pr.role);run(db,'UPDATE professionals SET userId=? WHERE id=?',user.id,id);audit(db,u,'provision','professional',id);return user});return reply(res,201,{user})}
    if(method==='PUT'&&id&&!sub){const old=getProfessional(db,id),v=professionalValues({...old,...await body(req)});must(v.rut===old.rut&&(!old.userId||(v.role===old.role&&v.correo===old.correo)),409,'Identidad o rol vinculado no modificable');transaction(db,()=>{run(db,'UPDATE professionals SET firstName=?,lastName=?,correo=?,telefono=?,direccion=?,role=? WHERE id=?',v.firstName,v.lastName,v.correo,v.telefono,v.direccion,v.role,id);audit(db,u,'update','professional',id)});return reply(res,200,getProfessional(db,id))}
    if(method==='DELETE'&&id&&!sub)throw err(409,'La eliminación de profesionales requiere un flujo de suspensión');
   }
   if(resource==='patient-professional'){
    if(method==='GET'&&id==='professional'&&sub&&extra==='patients'){must(u.role==='admin'||professionalFor(db,u)===sub,403,'Acceso restringido');return reply(res,200,all(db,'SELECT p.*, p.id patientId FROM patients p JOIN assignments a ON p.id=a.patientId WHERE a.professionalId=? AND p.archived=0',sub))}
    if(method==='GET'&&id==='patient'&&sub&&extra==='professionals'){getPatient(db,u,sub);const sql='SELECT a.professionalId, pr.firstName, pr.lastName, pr.role rol, pr.role,pr.correo FROM assignments a JOIN professionals pr ON a.professionalId=pr.id WHERE a.patientId=?';return reply(res,200,u.role==='admin'?all(db,sql,sub):all(db,sql+' AND a.professionalId=?',sub,professionalFor(db,u)??''))}
    admin(u);
    if(method==='POST'&&id==='assign'){const b=await body(req),pid=text(b.patientId,100),prid=text(b.professionalId,100);getPatient(db,u,pid);getProfessional(db,prid);transaction(db,()=>{run(db,'INSERT INTO assignments(patientId,professionalId) VALUES(?,?)',pid,prid);audit(db,u,'assign','patient',pid)});return reply(res,201,{patientId:pid,professionalId:prid})}
    if(method==='DELETE'&&id==='patient'&&sub&&extra==='professional'&&parts[5]){transaction(db,()=>{must(run(db,'DELETE FROM assignments WHERE patientId=? AND professionalId=?',sub,parts[5]).changes===1,404,'Asignación no encontrada');audit(db,u,'unassign','patient',sub)});return reply(res,204,null)}
   }
   if(Object.hasOwn(meta,resource)){
    const m=meta[resource];
    if(method==='GET'&&(!id||(id==='patient'&&sub)))return reply(res,200,recordRows(db,u,resource,id==='patient'?sub:null));
    if(resource==='payments')admin(u);
    if(method==='POST'&&!id){const b=await body(req),pid=text(b.patientId,100),prid=text(b.professionalId,100),v=m.parse(b);must(m.states.includes(v.status),400,'Estado inválido');
      const rid=randomUUID();transaction(db,()=>{if(resource==='appointments'&&u.role==='admin'){getPatient(db,u,pid);getProfessional(db,prid);const result=run(db,'INSERT OR IGNORE INTO assignments(patientId,professionalId) VALUES(?,?)',pid,prid);if(result.changes)audit(db,u,'assign','patient',pid)}ensurePair(db,u,pid,prid);run(db,'INSERT INTO '+resource+'(id,patientId,professionalId,'+m.fields.join(',')+') VALUES('+Array(m.fields.length+3).fill('?').join(',')+')',rid,pid,prid,...m.fields.map(k=>v[k]));audit(db,u,'create',resource,rid)});return reply(res,201,selectRecord(db,resource,rid))}
    if(id&&method==='PUT'&&!sub){const old=selectRecord(db,resource,id);must(old,404,'Registro no encontrado');ensurePair(db,u,old.patientId,old.professionalId);const b=await body(req);must(!b.patientId||b.patientId===old.patientId,409,'Paciente no modificable');must(!b.professionalId||b.professionalId===old.professionalId,409,'Profesional no modificable');must(!((resource==='payments'||resource==='appointments')&&old.status!=='pending'&&old.status!=='scheduled'),409,'Registro finalizado');const v=m.parse({...old,...b});must(m.states.includes(v.status),400,'Estado inválido');transaction(db,()=>{run(db,'UPDATE '+resource+' SET '+m.fields.map(k=>k+'=?').join(',')+' WHERE id=?',...m.fields.map(k=>v[k]),id);audit(db,u,'update',resource,id)});return reply(res,200,selectRecord(db,resource,id))}
    if(id&&method==='DELETE'&&!sub){const old=selectRecord(db,resource,id);must(old,404,'Registro no encontrado');ensurePair(db,u,old.patientId,old.professionalId);throw err(409,'No se eliminan registros clínicos o financieros: se conserva trazabilidad')}
   }
   if(['reports','configurations','categories','treatments','messages'].includes(resource)||(resource==='appointments'&&sub==='gps'))throw err(501,'Módulo pendiente de implementación en laboratorio');
   throw err(404,'Ruta no disponible');
  }catch(e){if(e.status)return reply(res,e.status,{mensaje:e.message});if(String(e.code??'').includes('SQLITE_CONSTRAINT')||String(e.message).includes('constraint failed'))return reply(res,409,{mensaje:'Conflicto de integridad de datos'});return reply(res,500,{mensaje:'Error interno; revisar el entorno de pruebas'})}
 });
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 const db=openDb(process.env.DB_PATH??'kinetotal.db');
 const server=createServer({db,secret:process.env.JWT_SECRET,origin:process.env.FRONTEND_ORIGIN??'http://127.0.0.1:3000'});
 server.listen(Number(process.env.PORT??3002),'127.0.0.1',()=>console.log('Kine Total lab API listening on loopback'));
}
