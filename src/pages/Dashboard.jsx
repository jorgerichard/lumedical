import React,{useEffect,useState} from 'react';
import {useNavigate} from 'react-router-dom';
import {useAuth} from '../context/AuthContext';
import {getAppointments,getPatients,getPayments} from '../services/api';
import './Dashboard.css';
const localDay=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Santiago',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const add=(d,n)=>{const x=new Date(d+'T12:00:00Z');x.setUTCDate(x.getUTCDate()+n);return x.toISOString().slice(0,10)};
const formatDate=d=>new Intl.DateTimeFormat('es-CL',{weekday:'short',day:'numeric',month:'short',timeZone:'UTC'}).format(new Date(d+'T12:00:00Z'));
const fmt=n=>new Intl.NumberFormat('es-CL',{style:'currency',currency:'CLP'}).format(n);
export default function Dashboard(){
 const {user}=useAuth(),navigate=useNavigate(),[data,setData]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const load=async()=>{setBusy(true);setError('');try{const [p,a,pay]=await Promise.all([getPatients(),getAppointments(),getPayments()]);setData({patients:p.data,appointments:a.data,payments:pay.data})}catch{setError('No se pudo actualizar el resumen. Intenta nuevamente.')}finally{setBusy(false)}};
 useEffect(()=>{load()},[]); // No polling: avoid waking the trial service while the tab sits idle.
 const day=localDay(),weekStart=add(day,-((new Date(day+'T12:00:00Z').getUTCDay()+6)%7)),weekEnd=add(weekStart,6);
 const ap=data?.appointments||[],active=ap.filter(a=>a.status==='scheduled'),week=ap.filter(a=>a.appointmentDate>=weekStart&&a.appointmentDate<=weekEnd&&a.status!=='cancelled');
 const month=day.slice(0,7),received=(data?.payments||[]).filter(p=>p.status==='paid'&&p.paymentDate?.slice(0,7)===month).reduce((s,p)=>s+Number(p.amount||0),0);
 const next=active.filter(a=>a.appointmentDate>=day).sort((a,b)=>(a.appointmentDate+a.appointmentTime).localeCompare(b.appointmentDate+b.appointmentTime)).slice(0,5);
 const metrics=[['Citas hoy',ap.filter(a=>a.appointmentDate===day&&a.status!=='cancelled').length,'Atenciones del día'],['Esta semana',week.length,'Agenda semanal'],['Pacientes',data?.patients.length||0,'Fichas activas'],['Pagos recibidos',fmt(received),'Este mes']];
 return <div className="dashboard-page">
 <header className="dashboard-header"><div><div className="dashboard-eyebrow">TU RESUMEN CLÍNICO</div><h2>Hola, {user?.firstName||'equipo'}</h2><p>{formatDate(day)}</p></div><button className="dashboard-refresh" type="button" disabled={busy} onClick={load} aria-label="Actualizar resumen">{busy?'Actualizando…':'↻ Actualizar'}</button></header>
 {error&&<p role="status" className="dashboard-error">{error}</p>}
 <div className="summary-grid">{metrics.map(([label,value,note])=><article className="summary-card" key={label}><h3>{label}</h3><strong>{!data?'—':value}</strong><small>{note}</small></article>)}</div>
 <section className="dashboard-quick"><div><h3>Acciones rápidas</h3><p>Todo lo necesario para organizar tus atenciones.</p></div><div className="dashboard-actions"><button onClick={()=>navigate('/appointments')}>Agendar atención</button><button onClick={()=>navigate('/patients')}>Ver pacientes</button>{['admin','kinesiologo'].includes(user?.role)&&<button onClick={()=>navigate('/reports')}>Informes</button>}<button onClick={()=>navigate('/payments')}>Ver pagos</button></div></section>
 <section className="dashboard-next"><div className="dashboard-section-heading"><h3>Próximas atenciones</h3><button onClick={()=>navigate('/appointments')}>Ver agenda →</button></div>
 {!data?<p>Cargando resumen…</p>:next.length===0?<p>No hay atenciones agendadas.</p>:<ul>{next.map(a=><li key={a.id}><div className="dashboard-time">{a.appointmentTime}</div><div className="dashboard-appointment"><strong>{a.patientFirstName} {a.patientLastName}</strong><p>{formatDate(a.appointmentDate)} · {a.professionalFirstName} {a.professionalLastName}</p><small>{a.reason||'Atención'}</small></div><span className="dashboard-badge">Agendada</span></li>)}</ul>}
 </section></div>
}
