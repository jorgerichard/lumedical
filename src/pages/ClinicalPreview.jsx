import React,{useState,useEffect} from 'react';
import {Link,useSearchParams} from 'react-router-dom';
import {useAuth} from '../context/AuthContext';
import {getPractice,updatePractice} from '../services/api';
import './Dashboard.css';
import './ClinicalPreview.css';

const modules=[['agenda','Agenda'],['pacientes','Pacientes'],['evolucion','Evolución'],['informes','Informes'],['pagos','Pagos']];
const status=['Sin cita','Pendiente','Atención registrada','Informe de prueba cerrado','Pago de prueba registrado','Pago de prueba confirmado'];
const fixtureNames=['Movilidad musculoesquelética','Rehabilitación funcional','Ejercicio terapéutico','Movilidad y equilibrio','Educación y autocuidado'];
const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Santiago',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const money=n=>'$'+n.toLocaleString('es-CL');
const caseName=n=>'Paciente de prueba '+String(n).padStart(3,'0');

export function ClinicalExercise({admin=false,professionalId=null}) {
 const [params,setParams]=useSearchParams();
 const module=modules.some(x=>x[0]===params.get('module'))?params.get('module'):'agenda';
 const setModule=m=>{const next=new URLSearchParams(params);next.set('module',m);setParams(next)};
 const [cases,setCases]=useState([]),[caseNo,setCaseNo]=useState(1),[busy,setBusy]=useState(true),[error,setError]=useState(''),[loaded,setLoaded]=useState(false);
 const [appointmentDate,setDate]=useState(today),[appointmentHour,setHour]=useState(10);
 const view=!!professionalId;
 const load=async()=>{setBusy(true);setError('');try{const r=await getPractice(professionalId);setCases(r.data.cases);setLoaded(true)}catch(e){setLoaded(false);setError(e.response?.data?.mensaje||'No se pudieron cargar los datos de prueba.')}finally{setBusy(false)}};
 useEffect(()=>{let active=true;getPractice(professionalId).then(r=>{if(active){setCases(r.data.cases);setLoaded(true)}}).catch(e=>{if(active)setError(e.response?.data?.mensaje||'No se pudieron cargar los datos de prueba.')}).finally(()=>{if(active)setBusy(false)});return()=>{active=false}},[professionalId]);
 const move=async(action)=>{if(busy||!loaded)return;setBusy(true);setError('');try{const r=await updatePractice(professionalId,{caseNo,action,...(action==='book'?{appointmentDate,appointmentHour}:{})});setCases(r.data.cases)}catch(e){setError(e.response?.data?.mensaje||'No se confirmó el guardado. Actualiza antes de continuar.');setLoaded(false)}finally{setBusy(false)}};
 const record=cases.find(c=>c.case_no===caseNo),step=record?.stage??0;
 const btn=(label,act)=> <button type="button" className="btn-primary" disabled={busy||!loaded} onClick={act}>{label}</button>;
 return <section className="dashboard-page clinical-preview">
  <div className="dashboard-header"><div><div className="dashboard-eyebrow">MI APLICACIÓN · PRUEBA PERSISTENTE</div><h2>Gestión clínica</h2><p>{view?'Vista del profesional seleccionado · sin suplantar su sesión.':'Tus casos ficticios se conservan al cerrar sesión.'}</p></div></div>
  <div className="clinical-preview-notice" role="note"><strong>Solo datos ficticios.</strong> Las actividades de prueba se guardan en PostgreSQL por cuenta. No se guardan expedientes reales ni se generan cobros.</div>
  {error&&<div role="alert" className="clinical-preview-notice">{error}</div>}
  <div className="clinical-preview-footer"><button type="button" className="dashboard-refresh" disabled={busy} onClick={load}>Actualizar datos</button>{view&&<Link to="/professionals" className="dashboard-refresh">Volver a profesionales</Link>}</div>
  {!loaded?<p role="status">{busy?'Cargando datos guardados…':'Actualiza para volver a cargar la prueba.'}</p>:<>
  <div className="summary-grid">{[['Pacientes de prueba','5'],['Citas agendadas',String(cases.length)],['Informes cerrados',String(cases.filter(c=>c.stage>=3).length)],['Pagos confirmados',money(cases.filter(c=>c.stage===5).length*30000)]].map(([label,value])=><div className="summary-card" key={label}><h3>{label}</h3><strong>{value}</strong></div>)}</div>
  <nav className="clinical-preview-tabs" aria-label="Módulos de demostración">{modules.map(([key,name])=><button key={key} type="button" aria-pressed={key===module} onClick={()=>setModule(key)}>{name}</button>)}</nav>
  <section className="dashboard-next clinical-preview-module" aria-label={modules.find(x=>x[0]===module)[1]}>
   <h3>{modules.find(x=>x[0]===module)[1]}</h3>
   <label>Selecciona un caso<select aria-label="Paciente de prueba" value={caseNo} onChange={e=>setCaseNo(Number(e.target.value))}>{fixtureNames.map((_,i)=><option key={i} value={i+1}>{caseName(i+1)}</option>)}</select></label>
   <div className="clinical-preview-case"><strong>{caseName(caseNo)}</strong><small>Identidad ficticia · {fixtureNames[caseNo-1]} · Sin RUT ni datos de contacto</small></div>
   {module==='agenda'&&<>{cases.length>0&&<div className="practice-agenda" aria-label="Citas de prueba guardadas">{[...cases].sort((a,b)=>a.appointment_date.localeCompare(b.appointment_date)||a.appointment_hour-b.appointment_hour).map(c=><button type="button" key={c.case_no} className="dashboard-refresh" onClick={()=>setCaseNo(c.case_no)}>{caseName(c.case_no)} · {c.appointment_date} · {c.appointment_hour}:00</button>)}</div>}<p>{record?'Cita: '+record.appointment_date+' · '+String(record.appointment_hour).padStart(2,'0')+':00 · 45 min':'Todavía sin cita.'}</p>{step===0&&!view&&<><label>Fecha de prueba<input type="date" value={appointmentDate} onChange={e=>setDate(e.target.value)}/></label><label>Hora<select value={appointmentHour} onChange={e=>setHour(Number(e.target.value))}>{Array.from({length:11},(_,i)=>i+8).map(h=><option key={h} value={h}>{h}:00</option>)}</select></label>{btn('Agendar cita de prueba',()=>move('book'))}</>}{step>=1&&btn('Ir a evolución',()=>setModule('evolucion'))}</>}
   {module==='pacientes'&&<><p>Ficha sintética predefinida. No contiene información personal.</p>{fixtureNames.map((n,i)=><button key={i} type="button" aria-pressed={caseNo===i+1} className="dashboard-refresh" onClick={()=>setCaseNo(i+1)}>{caseName(i+1)} · {status[cases.find(c=>c.case_no===i+1)?.stage??0]}</button>)}{btn('Ver agenda de prueba',()=>setModule('agenda'))}</>}
   {module==='evolucion'&&<><p>Ejemplo: movilidad activa y ejercicios supervisados.</p>{step===0?<p>Agenda primero la cita de prueba.</p>:step===1&&!view?btn('Registrar atención de prueba',()=>move('care')):step>=2?<p>Atención registrada (prueba).</p>:null}{step>=2&&btn('Ir a informes',()=>setModule('informes'))}</>}
   {module==='informes'&&<><p>Informe ficticio de evolución · Sin firma clínica.</p>{step<2?<p>Registra la atención primero.</p>:step===2&&!view?btn('Cerrar informe de prueba',()=>move('report')):step>=3?<p>Informe de prueba cerrado.</p>:null}{step>=3&&btn('Ir a pagos',()=>setModule('pagos'))}</>}
   {module==='pagos'&&<><p>Monto ficticio: $30.000 CLP · Sin transacción.</p>{step<3?<p>Cierra el informe de prueba primero.</p>:step===3&&!view?btn('Registrar pago de prueba',()=>move('payment')):step===4?<><p>Pago pendiente de confirmación ADMIN.</p>{admin&&btn('Confirmar pago de prueba',()=>move('confirm'))}</>:step===5?<p>Pago confirmado (prueba).</p>:null}</>}
   <div role="status" className="clinical-preview-stage">Estado del caso: {status[step]}{busy?' · Guardando…':''}</div>
  </section>
  <div className="clinical-preview-footer">{!view&&step>0&&<button type="button" disabled={busy} className="dashboard-refresh" onClick={()=>{if(window.confirm('¿Reiniciar solo este caso ficticio?'))move('reset')}}>Reiniciar caso de prueba</button>}<Link to={view?'/professionals':'/dashboard'} className="dashboard-refresh">Volver a {view?'profesionales':admin?'administración':'mi perfil'}</Link></div>
  </>}
 </section>
}
export default function ClinicalPreview(){
 const {user}=useAuth();const [params]=useSearchParams();
 const professionalId=params.get('professional')||null;
 if(professionalId&&user?.role!=='admin')return <p role="alert">Acceso restringido. <Link to="/clinical-preview">Volver a mi aplicación</Link></p>;
 return <ClinicalExercise key={(user?.id??'')+':'+(professionalId??'')} admin={user?.role==='admin'} professionalId={professionalId}/>;
}
