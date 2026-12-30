// Optional outbound invitation transport. The demo defaults to manual delivery.
// Only a specifically configured pilot recipient may receive an actual email.
import {createHash} from 'node:crypto';
const endpoint='https://api.resend.com/emails';
const from='Kine Total <invitaciones@avisos.kine-total.cl>';
const emailPattern=/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
const tokenPattern=/^[A-Za-z0-9_-]{43}$/;
export function createInvitationMailer({origin,mode='manual',apiKey='',pilotEmail='',fetchImpl=fetch}={}){
 if(mode==='manual')return {allowsRecipient:()=>false,send:async()=>({delivery:'manual'})};
 if(!['resend-pilot','resend-professional'].includes(mode))throw Error('Modo de correo inválido');
 const recipient=pilotEmail.trim().toLowerCase();
 if((mode==='resend-pilot'&&(!emailPattern.test(recipient)||recipient.endsWith('.invalid')))||!apiKey||!/^https:\/\/[a-z0-9.-]+\.up\.railway\.app$/.test(origin))throw Error('Correo piloto: configuración incompleta');
 const allowsRecipient=address=>mode==='resend-pilot'?address===recipient:typeof address==='string'&&emailPattern.test(address)&&!/[.]invalid$|[.]example$|[.]test$|[.]localhost$/i.test(address);
 const purpose=mode==='resend-pilot'?' profesional de prueba':' profesional';
 return {allowsRecipient,async send({email,token}){
  if(!allowsRecipient(email))return {delivery:'manual'};
  if(!tokenPattern.test(token))return {delivery:'failed'};
  const link=new URL('/register',origin);
  link.hash='invitation='+token;
  const text='Hola,\n\nEl administrador de Kine Total te ha invitado a activar una cuenta'+purpose+'.\n\nAbre este enlace privado para crear tu contraseña:\n'+link.href+'\n\nEs válido por 24 horas y de un solo uso. No lo compartas. Si no esperabas esta invitación, ignora el correo.\n\nKine Total';
  // Do not include patient data, a password, a real RUT, names or arbitrary HTML.
  const html='<p>Hola,</p><p>El administrador de <strong>Kine Total</strong> te ha invitado a activar una cuenta'+purpose+'.</p><p><a href="'+link.href+'" style="display:inline-block;background:#12626f;color:white;padding:12px 20px;border-radius:8px;font-weight:bold;text-decoration:none">Activar mi cuenta</a></p><p>El enlace es privado, válido por 24 horas y de un solo uso. No lo compartas. Si no esperabas esta invitación, ignora el correo.</p><p>Kine Total</p>';
  const idempotency='kine-invite/'+createHash('sha256').update(token).digest('hex');
  try{
   const res=await fetchImpl(endpoint,{method:'POST',redirect:'error',signal:AbortSignal.timeout(6000),headers:{Authorization:'Bearer '+apiKey,'Content-Type':'application/json','Idempotency-Key':idempotency},body:JSON.stringify({from,to:[email],subject:'Kine Total: activa tu cuenta profesional',text,html})});
   // A provider acceptance is not a receipt in the recipient inbox.
   if(!res.ok)return {delivery:res.status>=500?'uncertain':'failed'};
   const data=await res.json();
   return typeof data?.id==='string'&&data.id.length>0?{delivery:'accepted'}:{delivery:'uncertain'};
  }catch{return {delivery:'uncertain'}}
 }};
}
