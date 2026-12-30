// Private HTTPS laboratory only. All identities and records are synthetic.
const base=process.env.DEMO_ORIGIN??'https://127.0.0.1:8443';
const transport=process.env.DEMO_INTERNAL_URL??base;
if(transport!==base&&!/^http:\/\/127\.0\.0\.1:\d+$/.test(transport))throw Error('Internal seed transport must be loopback');
if(!/^https:\/\/127\.0\.0\.1:\d+$/.test(base)||!process.env.DEMO_ADMIN_PASSWORD||!process.env.DEMO_CLINICIAN_PASSWORD)throw Error('Requires isolated loopback demo and generated passwords');
const headers={'Content-Type':'application/json',Origin:base,'X-Kine-Request':'1'};
async function req(method,path,data,cookie){
 const r=await fetch(transport+'/api'+path,{method,headers:{...headers,...(cookie?{Cookie:cookie}:{})},body:data===undefined?undefined:JSON.stringify(data)});
 if(!r.ok)throw Error(method+' '+path+' failed '+r.status);return {data:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]};
}
const post=async(path,data,cookie)=>(await req('POST',path,data,cookie)).data;
const admin=(await req('POST','/auth/login',{email:'admin-demo@example.invalid',password:process.env.DEMO_ADMIN_PASSWORD})).cookie;
if((await req('GET','/patients',undefined,admin)).data.length)throw Error('Refusing to seed nonempty database');
const rut=n=>{const digits=String(n);const sum=[...digits].reverse().reduce((a,v,i)=>a+Number(v)*(2+i%6),0),dv=11-sum%11;return digits+'-'+(dv===11?'0':dv===10?'K':dv)};
const p=await post('/professionals',{firstName:'Kinesiólogo',lastName:'Demo',rut:rut(99000301),correo:'kine-demo@example.invalid',role:'kinesiologo',telefono:'000000000',direccion:'Domicilio ficticio'},admin);
const invite=await post('/professionals/'+p.id+'/invitation',{},admin);await post('/auth/accept-invitation',{token:invite.token,password:process.env.DEMO_CLINICIAN_PASSWORD});
const clin=(await req('POST','/auth/login',{email:'kine-demo@example.invalid',password:process.env.DEMO_CLINICIAN_PASSWORD})).cookie;
const a=await post('/patients',{rut:rut(99000302),firstName:'Paciente',lastName:'Demo A',birthDate:'1990-01-01',phone:'000000000',state:'Puente Alto'},admin);
const b=await post('/patients',{rut:rut(99000303),firstName:'Paciente',lastName:'Demo B',birthDate:'1990-01-01',phone:'000000000',state:'Maipú'},admin);
const day=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Santiago',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const visit=await post('/appointments',{patientId:a.id,professionalId:p.id,appointmentDate:day,appointmentTime:'09:00',durationMinutes:45,reason:'Demostración ficticia'},admin);
await post('/appointments',{patientId:b.id,professionalId:p.id,appointmentDate:day,appointmentTime:'11:00',durationMinutes:60,reason:'Próxima atención de prueba'},admin);
await post('/appointments/'+visit.id+'/care',{notes:'Evolución de demostración. Sin datos clínicos reales.',treatmentPerformed:'Registro ficticio de tratamiento para probar el sistema.',followupPlan:'Seguimiento de prueba.'},clin);
const payment=await post('/appointments/'+visit.id+'/payment',{amount:34900,paymentMethod:'transfer',description:'Pago ficticio, sin transacción'},admin);
await req('PUT','/payments/'+payment.payment.id,{status:'paid'},admin);
const report=await post('/reports',{patientId:a.id,reportName:'Informe clínico DEMO',reportType:'evolution',startDate:day,endDate:day,description:'Ejemplo sintético de informe finalizado. No corresponde a atención real.'},clin);
await req('PUT','/reports/'+report.id,{status:'final'},clin);
console.log('Private demo seeded with two synthetic patients, completed and pending visit, internal payment and final PDF report.');
