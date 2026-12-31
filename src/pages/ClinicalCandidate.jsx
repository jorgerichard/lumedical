import React,{useEffect,useState} from 'react';
import {useAuth} from '../context/AuthContext';
import {API,getProfessionals} from '../services/api';
import './ClinicalPreview.css';
import './Dashboard.css';

const empty={name:'',rut:'',address:'',insurance:'No informada',diagnosis:'',reason:'',medications:'',professionalId:''};
const dateToday=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Santiago',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const labels={name:'Nombre completo',rut:'RUT',address:'Dirección',insurance:'Previsión',diagnosis:'Diagnóstico médico',reason:'Motivo de consulta',medications:'Fármacos'};
const labAPI=(path,data)=>data?API.post('/clinical-lab/'+path,data):API.get('/clinical-lab/'+path);
export default function ClinicalCandidate(){
 const {user}=useAuth(),admin=user?.role==='admin';
 const [form,setForm]=useState(empty),[pros,setPros]=useState([]),[patients,setPatients]=useState([]),[appointments,setAppointments]=useState([]);
 const [patientId,setPatientId]=useState(''),[appointmentDate,setDate]=useState(dateToday),[appointmentTime,setTime]=useState('10:00'),[duration,setDuration]=useState(45);
 const [selected,setSelected]=useState(''),[notes,setNotes]=useState(''),[report,setReport]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
 const appointment=appointments.find(a=>a.id===selected),patient=patients.find(p=>p.id===(appointment?.patient_id??patientId));
 async function refresh(){const [p,a,r]=await Promise.all([labAPI('patients'),labAPI('appointments'),admin?getProfessionals():Promise.resolve({data:[]})]);setPatients(p.data);setAppointments(a.data);setPros(r.data.filter(x=>x.accountStatus==='active'))}
 useEffect(()=>{refresh().catch(e=>setError(e.response?.data?.mensaje||'Laboratorio no disponible'));},[user?.id]);
 const run=async(fn)=>{if(busy)return;setBusy(true);setMessage('');setError('');try{await fn();await refresh()}catch(e){setError(e.response?.data?.mensaje||'No se confirmó la operación')}finally{setBusy(false)}};
 const savePatient=e=>{e.preventDefault();run(async()=>{const r=await labAPI('patients',form);setPatientId(r.data.id);setForm(empty);setMessage('Paciente registrado y asignado correctamente.')})};
 const schedule=e=>{e.preventDefault();run(async()=>{const r=await labAPI('appointments',{patientId,appointmentDate,appointmentTime,duration});setSelected(r.data.id);setMessage('Cita registrada para el profesional asignado.')})};
 const saveNote=()=>run(async()=>{await labAPI('evolutions/'+selected,{notes,revision:appointment.revision});setMessage('Evolución guardada; versiones anteriores conservadas.')});
 const close=()=>run(async()=>{if(!window.confirm('¿Cerrar la epicrisis del laboratorio? El historial no se podrá modificar.'))return;const r=await labAPI('reports/'+selected,{revision:appointment.revision});setReport(r.data);setMessage('Epicrisis cerrada.')});
 const showReport=()=>run(async()=>{const r=await labAPI('reports/'+selected);setReport(r.data.snapshot)});
 return <section className="dashboard-page clinical-preview"><div className="dashboard-header"><div><div className="dashboard-eyebrow">CANDIDATO CLÍNICO · LABORATORIO LOCAL</div><h2>Gestión clínica</h2><p>Validación de formularios completos y permisos, sin acceso a la base publicada.</p></div></div>
 <p className="clinical-preview-notice" role="note">Entorno aislado de integración. Aunque acepta el formato real de los campos, utiliza exclusivamente casos sintéticos hasta la aprobación del entorno clínico.</p>
 {error&&<p className="clinical-preview-notice" role="alert">{error}</p>}{message&&<p role="status" className="practice-success">{message}</p>}
 {admin&&<form className="practice-clinical-form" onSubmit={savePatient}><h3>Registrar y asignar paciente</h3>
 {Object.entries(labels).map(([k,label])=><label key={k}>{label}{k==='insurance'?<select value={form[k]} onChange={e=>setForm(f=>({...f,[k]:e.target.value}))}>{['No informada','Fonasa','Isapre','Particular','Otra'].map(v=><option key={v}>{v}</option>)}</select>:['diagnosis','reason','medications'].includes(k)?<textarea rows={3} required maxLength={k==='diagnosis'?1000:2000} value={form[k]} onChange={e=>setForm(f=>({...f,[k]:e.target.value}))}/>:<input required maxLength={k==='rut'?15:k==='name'?140:300} value={form[k]} onChange={e=>setForm(f=>({...f,[k]:e.target.value}))}/>}</label>)}
 <label>Profesional a cargo<select required value={form.professionalId} onChange={e=>setForm(f=>({...f,professionalId:e.target.value}))}><option value="">Seleccionar profesional activo</option>{pros.map(p=><option key={p.id} value={p.id}>{p.firstName} {p.lastName}</option>)}</select></label><button className="btn-primary" disabled={busy}>Guardar paciente</button></form>}
 <section className="dashboard-next clinical-preview-module"><h3>{admin?'Pacientes registrados':'Mis pacientes asignados'}</h3>{patients.length?patients.map(p=><button key={p.id} className="dashboard-refresh" onClick={()=>{setPatientId(p.id);setSelected('');setReport(null)}}>{p.name} · {p.professionalFirstName} {p.professionalLastName}</button>):<p>Sin pacientes.</p>}{patient&&<dl className="practice-intake-summary">{Object.entries(labels).map(([key,label])=><div key={key}><dt>{label}</dt><dd>{patient[key]}</dd></div>)}</dl>}</section>
 {admin&&<form className="practice-clinical-form" onSubmit={schedule}><h3>Agendar atención</h3><label>Paciente<select required value={patientId} onChange={e=>setPatientId(e.target.value)}><option value="">Seleccionar</option>{patients.map(p=><option key={p.id} value={p.id}>{p.name} · {p.professionalFirstName} {p.professionalLastName}</option>)}</select></label><label>Fecha<input type="date" required value={appointmentDate} onChange={e=>setDate(e.target.value)}/></label><label>Hora<input type="time" required value={appointmentTime} onChange={e=>setTime(e.target.value)}/></label><label>Duración<select value={duration} onChange={e=>setDuration(Number(e.target.value))}>{Array.from({length:12},(_,i)=>(i+1)*15).map(v=><option key={v} value={v}>{v} min</option>)}</select></label><button className="btn-primary" disabled={busy}>Agendar</button></form>}
 <section className="dashboard-next clinical-preview-module"><h3>{admin?'Agenda ADMIN':'Mi agenda · Solo lectura'}</h3>{appointments.length?appointments.map(a=><button key={a.id} className="dashboard-refresh" onClick={()=>{setSelected(a.id);setNotes(a.latest_note??'');setReport(null)}}>{a.patientName} · {a.appointment_date} {a.appointment_time} · {a.stage}</button>):<p>Sin citas.</p>}</section>
 {appointment&&<section className="practice-clinical-form"><h3>Evolución de {appointment.patientName}</h3>
 {!admin&&appointment.stage!=='closed'?<><label>Registro de atención<textarea rows={8} maxLength={8000} value={notes} onChange={e=>setNotes(e.target.value)}/></label><button type="button" className="btn-primary" disabled={busy||!notes.trim()} onClick={saveNote}>Guardar evolución</button>{appointment.stage==='documented'&&<button type="button" className="btn-secondary" disabled={busy||notes!==appointment.latest_note} onClick={close}>Cerrar epicrisis</button>}</>:<p className="practice-note-text">{appointment.latest_note??'Sin evolución'}</p>}
 {appointment.stage==='closed'&&<button type="button" className="dashboard-refresh" disabled={busy} onClick={showReport}>Consultar epicrisis cerrada</button>}
 {report&&<div className="clinical-preview-case"><h3>Epicrisis</h3><dl>{Object.entries(labels).map(([key,label])=><div key={key}><dt>{label}</dt><dd>{report[key]}</dd></div>)}</dl><p className="practice-note-text">{report.notes}</p><small>Candidato de laboratorio, sin firma clínica.</small></div>}</section>}
 </section>
}
