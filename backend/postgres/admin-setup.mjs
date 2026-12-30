// First-administrator activation: only a configured owner mailbox, no public registration.
// Store a hash before attempting delivery; restart cannot resend the same generation.
import {randomBytes,createHash} from 'node:crypto';
const hash=t=>createHash('sha256').update(t).digest('hex');
export function makeTotpSecret(){
 const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';const raw=randomBytes(20);let out='',acc=0,bits=0;
 for(const b of raw){acc=(acc<<8)|b;bits+=8;while(bits>=5){bits-=5;out+=alphabet[(acc>>bits)&31]}}
 return out;
}
export async function prepareAdminSetup({db,email,origin,apiKey,generation='initial',fetchImpl=fetch}){
 if(!/^[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+$/.test(email??'')||/[.]invalid$|[.]test$|[.]example$/i.test(email)||!/^https:\/\/[a-z0-9-]+\.up\.railway\.app$/.test(origin??'')||!apiKey||!/^[-a-z0-9]{1,40}$/.test(generation))throw Error('Invalid administrator setup configuration');
 const token=randomBytes(32).toString('base64url'),c=await db.connect();let issue=false;
 try{await c.query('BEGIN');await c.query("SELECT pg_advisory_xact_lock(19478812)");const existing=await c.query("SELECT 1 FROM users WHERE role='admin'");
  if(!existing.rowCount){const prev=(await c.query('SELECT generation FROM admin_setup WHERE id=1 FOR UPDATE')).rows[0];
   if(prev?.generation!==generation){await c.query("INSERT INTO admin_setup(id,email,tokenHash,expiresAt,generation,delivery) VALUES(1,$1,$2,now()+interval '24 hours',$3,'pending') ON CONFLICT(id) DO UPDATE SET email=EXCLUDED.email,tokenHash=EXCLUDED.tokenHash,expiresAt=EXCLUDED.expiresAt,generation=EXCLUDED.generation,delivery='pending',consumedAt=NULL",[email,hash(token),generation]);issue=true;}}
  await c.query('COMMIT');
 }catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}
 if(!issue)return 'unchanged';
 const link=origin+'/admin-setup#activation='+token;
 const body={from:'Kine Total <invitaciones@avisos.kine-total.cl>',to:[email],subject:'Kine Total: activa tu cuenta de administrador',text:'Hola,\n\nConfigura tu cuenta ADMIN de Kine Total en este enlace privado: '+link+'\n\nDefine tu contraseña y conecta tu aplicación de autenticación. Válido 24 horas y de un solo uso. No compartas el enlace ni los códigos.\n\nKine Total',html:'<p>Hola,</p><p>Configura tu cuenta de administrador de Kine Total.</p><p><a href="'+link+'">Activar administrador</a></p><p>Define tu propia contraseña y configura tu autenticador. Enlace privado, válido 24 horas y de un solo uso.</p>'};
 let status='uncertain';try{const r=await fetchImpl('https://api.resend.com/emails',{method:'POST',redirect:'error',signal:AbortSignal.timeout(6000),headers:{Authorization:'Bearer '+apiKey,'Content-Type':'application/json','Idempotency-Key':'kine-admin-setup/'+hash(token)},body:JSON.stringify(body)});if(r.ok){const data=await r.json();if(typeof data?.id==='string'&&data.id)status='accepted'}else if(r.status<500)status='failed'}catch{}
 await db.query('UPDATE admin_setup SET delivery=$1 WHERE id=1 AND tokenHash=$2',[status,hash(token)]);
 return status;
}
