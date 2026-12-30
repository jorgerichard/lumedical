const base='http://127.0.0.1:3002/api',headers={'Content-Type':'application/json',Origin:process.env.FRONTEND_ORIGIN,'X-Kine-Request':'1'};
const r=await fetch(base+'/auth/login',{method:'POST',headers,body:JSON.stringify({email:process.env.ADMIN_EMAIL,password:process.env.ADMIN_PASSWORD})});
if(!r.ok)throw Error('Login de laboratorio falló');
const cookie=r.headers.get('set-cookie').split(';')[0];
function rut(n){const x=String(n);let sum=0,m=2;for(let i=x.length-1;i>=0;i--){sum+=Number(x[i])*m;m=m===7?2:m+1}const dv=11-sum%11;return x+'-'+(dv===11?'0':dv===10?'K':dv)}
for(let i=0;i<20;i++){const res=await fetch(base+'/patients',{method:'POST',headers:{...headers,Cookie:cookie},body:JSON.stringify({rut:rut(99000100+i),firstName:'QA',lastName:'Ficticio '+i,birthDate:'1990-01-01',phone:'000000000',state:'Santiago'})});if(!res.ok)throw Error('No se pudo crear ficha sintética')}
const read=await fetch(base+'/patients',{headers:{Cookie:cookie}});if(!read.ok||(await read.json()).length!==20)throw Error('No se verificó dataset sintético');
console.log(cookie);
