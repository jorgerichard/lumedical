import React,{useState,useEffect} from 'react';
import {Link,useSearchParams} from 'react-router-dom';
import {useAuth} from '../context/AuthContext';
import {getPractice,updatePractice,getProfessionals} from '../services/api';
import {IntakeForm,EvolutionForm,IntakeSummary} from './PracticeClinicalForms';
import './Dashboard.css';
import './ClinicalPreview.css';

const modules=[['agenda','Agenda'],['pacientes','Pacientes'],['evolucion','Evolución'],['informes','Informes'],['pagos','Pagos']];
const status=['Asignado · sin cita','Pendiente','Atención registrada','Informe de prueba cerrado','Pago de prueba registrado','Pago de prueba confirmado'];
const fixtureNames=['Movilidad musculoesquelética','Rehabilitación funcional','Ejercicio terapéutico','Movilidad y equilibrio','Educación y autocuidado'];
const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Santiago',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const money=n=>'$'+n.toLocaleString('es-CL');
const caseName=n=>'Paciente de prueba '+String(n).padStart(3,'0');

export function ClinicalExercise({admin=false,professionalId=null,professionalSelector=null,canAssign=false}) {
 const [params,setParams]=useSearchParams();
 const module=modules.some(x=>x[0]===params.get('module'))?params.get('module'):'agenda';
 const setModule=m=>{const next=new URLSearchParams(params);next.set('module',m);setParams(next)};
 const [cases,setCases]=useState([]),[caseNo,setCaseNo]=useState(1),[newCase,setNewCase]=useState(''),[busy,setBusy]=useState(true),[error,setError]=useState(''),[loaded,setLoaded]=useState(false),[notice,setNotice]=useState('');
 const [appointmentDate,setDate]=useState(today),[appointmentHour,setHour]=useState(10);
 const [professional,setProfessional]=useState(null);
 const view=!!professionalId;
 const receive=r=>{setCases(r.data.cases);setProfessional(r.data.professional??null);setLoaded(true)};
 const load=async()=>{setBusy(true);setError('');try{receive(await getPractice(professionalId))}catch(e){setLoaded(false);setError(e.response?.data?.mensaje||'No se pudieron cargar los datos de prueba.')}finally{setBusy(false)}};
 useEffect(()=>{let active=true;getPractice(professionalId).then(r=>{if(active)receive(r)}).catch(e=>{if(active)setError(e.response?.data?.mensaje||'No se pudieron cargar los datos de prueba.')}).finally(()=>{if(active)setBusy(false)});return()=>{active=false}},[professionalId]);
 const record=cases.find(c=>c.case_no===caseNo)??cases[0],step=record?.stage??0;
 const move=async(action,n=record?.case_no,extra={})=>{if(busy||!loaded||!n)return;setBusy(true);setError('');try{const r=await updatePractice(professionalId,{caseNo:n,action,...(['book','intake','care','edit-care','report'].includes(action)?{revision:record?.revision??0}:{}),...(action==='book'?{appointmentDate,appointmentHour}:{}),...extra});receive(r);if(action==='assign'){setCaseNo(n);setNewCase('');setNotice(caseName(n)+' asignado correctamente a '+(r.data.professional?[r.data.professional.firstName,r.data.professional.lastName].join(' '):'profesional seleccionado')+'.')}else if(action==='book'){setNotice('Ficha guardada y cita agendada. El profesional ya puede consultarla.')}else if(action==='intake'){setNotice('Ficha de ingreso actualizada.')}else if(action==='care'||action==='edit-care'){setNotice('Evolución guardada correctamente.')}}catch(e){setError(e.response?.data?.mensaje||'No se confirmó el guardado. Conserva tu borrador y revisa antes de volver a guardar.')}finally{setBusy(false)}};
 const btn=(label,act)=> <button type="button" className="btn-primary" disabled={busy||!loaded} onClick={act}>{label}</button>;
 const available=fixtureNames.map((_,i)=>i+1).filter(n=>!cases.some(c=>c.case_no===n));
 const booked=cases.filter(c=>c.stage>=1);
 const assignmentCase=available.includes(Number(newCase))?Number(newCase):(available[0]??0);
 return <section className="dashboard-page clinical-preview">
  <div className="dashboard-header"><div><div className="dashboard-eyebrow">MI APLICACIÓN · PRUEBA PERSISTENTE</div><h2>Gestión clínica</h2><p>{view?'Vista administrativa del profesional a cargo: '+(professional?[professional.firstName,professional.lastName].join(' '):'cargando…'):admin?'Tu panel ADMIN · selecciona un profesional para asignar pacientes.':'Tus casos asignados se conservan al cerrar sesión.'}</p></div></div>
  <div className="clinical-preview-notice compact-practice-note" role="note"><strong>Modo de prueba:</strong> solo datos ficticios persistentes, sin expedientes reales ni cobros.</div>
  {admin&&module==='pacientes'?<section className="dashboard-next clinical-preview-module practice-assignment" aria-label="Agregar paciente">
    <h3>Agregar paciente de prueba</h3>
    <p>1. Elige al profesional a cargo.</p>{professionalSelector}
    {!view?<p>Selecciona un profesional a cargo para continuar.</p>:!canAssign?<p role="status">El profesional debe estar activo para recibir pacientes.</p>:!loaded?<p role="status">{busy?'Cargando casos disponibles…':'Actualiza los datos para continuar.'}</p>:<>
    <label>2. Paciente ficticio<select aria-label="Nuevo paciente ficticio" value={assignmentCase} onChange={e=>setNewCase(e.target.value)} disabled={!available.length||busy}>{!available.length?<option value="0">Sin casos disponibles</option>:available.map(n=><option key={n} value={n}>{caseName(n)} · {fixtureNames[n-1]}</option>)}</select></label>
    <button type="button" className="btn-primary" disabled={!assignmentCase||busy} onClick={()=>move('assign',assignmentCase)}>{busy?'Guardando…':'Asignar paciente de prueba'}</button>
    {!available.length&&<p>Se utilizaron los cinco casos disponibles para este profesional.</p>}
    </>}
    {notice&&<div className="practice-success" role="status">{notice}{record&&record.stage===0&&<button type="button" className="dashboard-refresh" onClick={()=>setModule('agenda')}>Agendar ahora</button>}</div>}
   </section>:admin&&<section className="dashboard-next clinical-preview-module practice-assignment"><h3>Profesional a cargo</h3>{professionalSelector}<Link className="dashboard-refresh" to={'/clinical-preview?module=pacientes'+(professionalId?'&professional='+encodeURIComponent(professionalId):'')}>Agregar paciente de prueba</Link></section>}
  {notice&&module!=='pacientes'&&<div role="status" className="practice-success">{notice}</div>}
  {error&&<div role="alert" className="clinical-preview-notice">{error}</div>}
  <div className="clinical-preview-footer"><button type="button" className="dashboard-refresh" disabled={busy} onClick={load}>Actualizar datos</button>{view&&<Link to="/professionals" className="dashboard-refresh">Volver a profesionales</Link>}</div>
  {!loaded?<p role="status">{busy?'Cargando datos guardados…':'Actualiza para volver a cargar la prueba.'}</p>:<>
  <div className="summary-grid">{[['Pacientes de prueba',String(cases.length)],['Citas agendadas',String(booked.length)],['Informes cerrados',String(cases.filter(c=>c.stage>=3).length)],['Pagos confirmados',money(cases.filter(c=>c.stage===5).length*30000)]].map(([label,value])=><div className="summary-card" key={label}><h3>{label}</h3><strong>{value}</strong></div>)}</div>
  <nav className="clinical-preview-tabs" aria-label="Módulos de demostración">{modules.map(([key,name])=><button key={key} type="button" aria-pressed={key===module} onClick={()=>setModule(key)}>{name}</button>)}</nav>
  <section className="dashboard-next clinical-preview-module practice-workspace" aria-label={modules.find(x=>x[0]===module)[1]}>
   <h3>{modules.find(x=>x[0]===module)[1]}</h3>
   {module==='agenda'&&!admin&&<p>Agenda de solo lectura. Solo ADMIN puede agendar citas.</p>}
   {!record?<p>{admin?'No hay pacientes en esta vista. Selecciona un profesional y agrega un paciente ficticio.':'Aún no tienes pacientes asignados. El administrador los asignará y agendará.'}</p>:<>
   <label>Selecciona un paciente<select aria-label="Paciente de prueba" value={record.case_no} onChange={e=>setCaseNo(Number(e.target.value))}>{cases.map(c=><option key={c.case_no} value={c.case_no}>{caseName(c.case_no)}</option>)}</select></label>
   <div className="clinical-preview-case"><strong>{caseName(record.case_no)}</strong><small>Identidad ficticia · {fixtureNames[record.case_no-1]} · {view&&professional?'Responsable: '+professional.firstName+' '+professional.lastName:'Sin RUT ni datos de contacto'}</small></div>
   {module==='agenda'&&<>{booked.length>0&&<div className="practice-agenda" aria-label="Citas de prueba guardadas">{[...booked].sort((a,b)=>a.appointment_date.localeCompare(b.appointment_date)||a.appointment_hour-b.appointment_hour).map(c=><button type="button" key={c.case_no} className="dashboard-refresh" onClick={()=>setCaseNo(c.case_no)}>{caseName(c.case_no)} · {c.appointment_date} · {c.appointment_hour}:00</button>)}</div>}<p>{step>=1?'Cita: '+record.appointment_date+' · '+String(record.appointment_hour).padStart(2,'0')+':00 · 45 min':'Todavía sin cita.'}</p>{step===0&&admin&&<IntakeForm key={record.case_no+':'+record.revision} record={record} busy={busy} onSave={intake=>move('book',record.case_no,{intake,syntheticConfirmed:true})}><label>Fecha de prueba<input type="date" required value={appointmentDate} onChange={e=>setDate(e.target.value)}/></label><label>Hora<select value={appointmentHour} onChange={e=>setHour(Number(e.target.value))}>{Array.from({length:11},(_,i)=>i+8).map(h=><option key={h} value={h}>{h}:00</option>)}</select></label></IntakeForm>}{step>=1&&btn('Ir a evolución',()=>setModule('evolucion'))}</>}
   {module==='pacientes'&&<><IntakeSummary record={record}/>{admin&&step>=1&&step<=2&&<IntakeForm key={record.case_no+':'+record.revision} record={record} busy={busy} onSave={intake=>move('intake',record.case_no,{intake,syntheticConfirmed:true})}/>}<p>Datos exclusivamente ficticios.</p>{cases.map(c=><button key={c.case_no} type="button" aria-pressed={record.case_no===c.case_no} className="dashboard-refresh" onClick={()=>setCaseNo(c.case_no)}>{caseName(c.case_no)} · {status[c.stage]}</button>)}{btn('Ver agenda de prueba',()=>setModule('agenda'))}</>}
   {module==='evolucion'&&<>{step===0?<p>ADMIN debe agendar primero la cita de prueba.</p>:<> <IntakeSummary record={record}/>{!view&&step<=2?<EvolutionForm key={record.case_no+':'+record.revision} record={record} busy={busy} onSave={evolutionNote=>move(step===1?'care':'edit-care',record.case_no,{evolutionNote,syntheticConfirmed:true})}/>:<><h3>Evolución guardada</h3><p className="practice-note-text">{record.evolution_note??'Sin evolución escrita.'}</p>{step>=3&&<p>Informe cerrado: evolución de solo lectura.</p>}</>}</>}{step>=2&&btn('Ir a informes',()=>setModule('informes'))}</>}
   {module==='informes'&&<><IntakeSummary record={record} epicrisis/>{step<2?<p>Registra la atención primero.</p>:step===2&&!view?(record.evolution_note?btn('Cerrar informe de prueba',()=>move('report')):<p>Guarda la evolución escrita antes de cerrar.</p>):step>=3?<p>Informe de prueba cerrado.</p>:null}{step>=3&&btn('Ir a pagos',()=>setModule('pagos'))}</>}
   {module==='pagos'&&<><p>Monto ficticio: $30.000 CLP · Sin transacción.</p>{step<3?<p>Cierra el informe de prueba primero.</p>:step===3&&!view?btn('Registrar pago de prueba',()=>move('payment')):step===4?<><p>Pago pendiente de confirmación ADMIN.</p>{admin&&btn('Confirmar pago de prueba',()=>move('confirm'))}</>:step===5?<p>Pago confirmado (prueba).</p>:null}</>}
   <div role="status" className="clinical-preview-stage">Estado del caso: {status[step]}{busy?' · Guardando…':''}</div>
   </>}
  </section>
  <div className="clinical-preview-footer"><Link to={view?'/professionals':'/dashboard'} className="dashboard-refresh">Volver a {view?'profesionales':admin?'administración':'mi perfil'}</Link></div>
  </>}
 </section>
}

export default function ClinicalPreview(){
 const {user}=useAuth();const [params,setParams]=useSearchParams();const admin=user?.role==='admin';
 const professionalId=params.get('professional')||null;
 const [professionals,setProf]=useState([]),[error,setError]=useState(''),[loading,setLoading]=useState(admin);
 const reload=()=>{setLoading(true);setError('');getProfessionals().then(r=>setProf(Array.isArray(r.data)?r.data:[])).catch(()=>setError('No se pudieron cargar los profesionales.')).finally(()=>setLoading(false))};
 useEffect(()=>{if(admin)reload()},[admin]);
 if(professionalId&&!admin)return <p role="alert">Acceso restringido. <Link to="/clinical-preview">Volver a mi aplicación</Link></p>;
 const labels={active:'Activo',suspended:'Suspendido',invited:'Invitación pendiente',unlinked:'Sin activar'};
 const active=professionals.filter(p=>p.userId&&p.accountStatus==='active');
 const selected=professionals.find(p=>p.id===professionalId);
 const selector=admin?<><label>Profesional a cargo<select aria-label="Profesional a cargo" value={professionalId??''} disabled={loading||!!error} onChange={e=>{const n=new URLSearchParams(params);e.target.value?n.set('professional',e.target.value):n.delete('professional');setParams(n)}}><option value="">Seleccionar profesional</option>{professionals.map(p=><option key={p.id} value={p.id} disabled={!p.userId||p.accountStatus!=='active'}>{p.firstName} {p.lastName} · {labels[p.accountStatus]||'Pendiente'}</option>)}</select></label>
 {loading&&<p role="status">Cargando profesionales…</p>}{error&&<><p role="alert">{error}</p><button type="button" className="dashboard-refresh" onClick={reload}>Reintentar</button></>}
 {!loading&&!error&&active.length===0&&<p role="status">No hay profesionales activos. Primero deben activar su invitación. <Link to="/professionals">Gestionar profesionales</Link></p>}</>:null;
 return <ClinicalExercise key={(user?.id??'')+':'+(professionalId??'')} admin={admin} professionalId={professionalId} professionalSelector={selector} canAssign={!!selected?.userId&&selected.accountStatus==='active'}/>;
}
