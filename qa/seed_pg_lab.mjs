const base='http://127.0.0.1:3002/api',headers={'Content-Type':'application/json',Origin:process.env.FRONTEND_ORIGIN,'X-Kine-Request':'1'};
const r=await fetch(base+'/auth/login',{method:'POST',headers,body:JSON.stringify({email:process.env.ADMIN_EMAIL,password:process.env.ADMIN_PASSWORD})});
if(!r.ok)throw Error('Login de laboratorio falló');
const cookie=r.headers.get('set-cookie').split(';')[0];
function rut(n){const x=String(n);let sum=0,m=2;for(let i=x.length-1;i>=0;i--){sum+=Number(x[i])*m;m=m===7?2:m+1}const dv=11-sum%11;return x+'-'+(dv===11?'0':dv===10?'K':dv)}
const ids=[];for(let i=0;i<20;i++){const res=await fetch(base+'/patients',{method:'POST',headers:{...headers,Cookie:cookie},body:JSON.stringify({rut:rut(99000100+i),firstName:'QA',lastName:'Ficticio '+i,birthDate:'1990-01-01',phone:'000000000',state:'Santiago'})});if(!res.ok)throw Error('No se pudo crear ficha sintética');ids.push((await res.json()).id)}
const read=await fetch(base+'/patients',{headers:{Cookie:cookie}});if(!read.ok||(await read.json()).length!==20)throw Error('No se verificó dataset sintético');
const post=async(path,body)=>{const response=await fetch(base+path,{method:'POST',headers:{...headers,Cookie:cookie},body:JSON.stringify(body)});if(!response.ok)throw Error('Fixture agenda');return response.json()};
const pr=await post('/professionals',{rut:rut(99000900),firstName:'QA',lastName:'Agenda',correo:'agenda@example.invalid',role:'kinesiologo'});
for(let i=0;i<20;i++)await post('/appointments',{patientId:ids[i],professionalId:pr.id,appointmentDate:'2027-02-'+String(i+1).padStart(2,'0'),appointmentTime:'09:00',durationMinutes:45,reason:'QA'});
const agenda=await fetch(base+'/appointments',{headers:{Cookie:cookie}});if(!agenda.ok||(await agenda.json()).length!==20)throw Error('Agenda sintética incompleta');
console.log(cookie);
