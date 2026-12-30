import assert from 'node:assert/strict';
const base='https://127.0.0.1:8443/api',headers={'Content-Type':'application/json',Origin:'https://127.0.0.1:8443','X-Kine-Request':'1'};
async function login(email,password){const r=await fetch(base+'/auth/login',{method:'POST',headers,body:JSON.stringify({email,password})});assert.equal(r.status,200);assert.match(r.headers.get('set-cookie'),/HttpOnly.*Secure/);return r.headers.get('set-cookie').split(';')[0]}
const admin=await login('admin-demo@example.invalid',process.env.DEMO_ADMIN_PASSWORD);const clin=await login('kine-demo@example.invalid',process.env.DEMO_CLINICIAN_PASSWORD);
const get=async(path,cookie)=>{const r=await fetch(base+path,{headers:cookie?{Cookie:cookie}:{}});assert.equal(r.status,200);return r.json()};
assert.equal((await fetch(base+'/patients')).status,401);
const patients=await get('/patients',admin),visits=await get('/appointments',admin),reports=await get('/reports',clin);
assert.equal(patients.length,2);assert.ok(patients.every(p=>p.lastName.startsWith('Demo')));
assert.equal(visits.length,2);
const completed=visits.find(v=>v.status==='completed');assert.ok(completed);
const care=await get('/appointments/'+completed.id+'/care',admin);
assert.ok(care.clinical.appointmentId===completed.id&&care.payment.appointmentId===completed.id&&care.payment.amount===34900&&care.payment.status==='paid');
assert.equal(reports.length,1);assert.equal(reports[0].status,'final');
const pdf=await fetch(base+'/reports/'+reports[0].id+'/pdf',{headers:{Cookie:clin}});
assert.equal(pdf.status,200);assert.equal(Buffer.from(await pdf.arrayBuffer()).subarray(0,4).toString(),'%PDF');
assert.equal((await fetch(base+'/reports/'+reports[0].id+'/pdf')).status,401);
console.log('DEMO VERIFIED: two synthetic patients, two visits, linked clinical care and payment, private PDF, no anonymous access.');
