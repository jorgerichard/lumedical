import React,{useEffect,useState} from 'react';
import {useAuth} from '../context/AuthContext';
import {getAppointments,createAppointment,updateAppointment,getPatients,getProfessionals} from '../services/api';
import './Pages.css';
const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Santiago',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const add=(d,n)=>{const x=new Date(d+'T12:00:00Z');x.setUTCDate(x.getUTCDate()+n);return x.toISOString().slice(0,10)};
const dateLabel=d=>new Intl.DateTimeFormat('es-CL',{weekday:'long',day:'numeric',month:'short',timeZone:'UTC'}).format(new Date(d+'T12:00:00Z'));
const statuses={scheduled:'Agendada',completed:'Completada',cancelled:'Cancelada'};
export default function Appointments({initialView='week'}){
 const {user}=useAuth(),admin=user?.role==='admin';
 const [rows,setRows]=useState([]),[patients,setPatients]=useState([]),[professionals,setProfessionals]=useState([]),[date,setDate]=useState(today),[view,setView]=useState(initialView),[pro,setPro]=useState(''),[status,setStatus]=useState(''),[form,setForm]=useState(null),[editing,setEditing]=useState(null),[msg,setMsg]=useState(''),[busy,setBusy]=useState(false);
 const refresh=async()=>{const a=await getAppointments();setRows(a.data)};
 useEffect(()=>{Promise.all([refresh(),getPatients().then(r=>setPatients(r.data)),getProfessionals().then(r=>setProfessionals(r.data))]).catch(()=>setMsg('No se pudo cargar la agenda.'))},[]);
 const start=view==='week'?add(date,-((new Date(date+'T12:00:00Z').getUTCDay()+6)%7)):date;
 const days=Array.from({length:view==='week'?7:1},(_,i)=>add(start,i));
 const visible=rows.filter(r=>days.includes(r.appointmentDate)&&(!pro||r.professionalId===pro)&&(!status||r.status===status)).sort((a,b)=>(a.appointmentDate+a.appointmentTime).localeCompare(b.appointmentDate+b.appointmentTime));
 const endTime=r=>{const [h,m]=r.appointmentTime.split(':').map(Number),t=h*60+m+r.durationMinutes;return String(Math.floor(t/60)).padStart(2,'0')+':'+String(t%60).padStart(2,'0')};
 const begin=d=>{setEditing(null);setForm({patientId:'',professionalId:admin?'':professionals[0]?.id||'',appointmentDate:d,appointmentTime:'09:00',durationMinutes:60,reason:''})};
 const edit=r=>{setEditing(r.id);setForm(Object.fromEntries(['patientId','professionalId','appointmentDate','appointmentTime','durationMinutes','reason'].map(k=>[k,r[k]])))};
 const change=e=>setForm({...form,[e.target.name]:e.target.name==='durationMinutes'?Number(e.target.value):e.target.value});
 const submit=async e=>{e.preventDefault();setBusy(true);try{if(editing)await updateAppointment(editing,form);else await createAppointment(form);setDate(form.appointmentDate);setForm(null);setEditing(null);await refresh();setMsg(editing?'Atención reprogramada.':'Atención agendada.')}catch(e){setMsg(e.response?.status===409?'Conflicto de horario o registro cerrado. Revisa la disponibilidad.':e.response?.data?.mensaje||'No se pudo guardar.')}finally{setBusy(false)}};
 const close=async(r,s)=>{if(!window.confirm(s==='completed'?'¿Confirmar atención completada?':'¿Cancelar esta atención?'))return;setBusy(true);try{await updateAppointment(r.id,{status:s});await refresh();setMsg(s==='completed'?'Atención completada.':'Atención cancelada.')}catch(e){setMsg(e.response?.data?.mensaje||'No se pudo cambiar el estado.')}finally{setBusy(false)}};
 return <div className="page"><h2>Agenda de atenciones</h2><p>Horario local de Chile · {admin?'Agenda del equipo':'Tus pacientes asignados'}</p>
 {msg&&<p role="status" className="status-message">{msg}</p>}
 <div className="form-container">
 <label>Fecha de consulta<input aria-label="Fecha de consulta" type="date" value={date} onChange={e=>{if(e.target.value)setDate(e.target.value)}}/></label>
 <button onClick={()=>setDate(add(date,view==='week'?-7:-1))}>← Anterior</button><button onClick={()=>setDate(today())}>Hoy</button><button onClick={()=>setDate(add(date,view==='week'?7:1))}>Siguiente →</button>
 <label>Vista<select value={view} onChange={e=>setView(e.target.value)}><option value="week">Semana</option><option value="day">Día</option></select></label>
 {admin&&<label>Profesional<select value={pro} onChange={e=>setPro(e.target.value)}><option value="">Todos</option>{professionals.map(p=><option key={p.id} value={p.id}>{p.firstName} {p.lastName}</option>)}</select></label>}
 <label>Estado<select value={status} onChange={e=>setStatus(e.target.value)}><option value="">Todos</option>{Object.entries(statuses).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
 <button className="btn-primary" disabled={busy} onClick={()=>begin(date)}>+ Nueva atención</button></div>
 {form&&<form className="form-container" onSubmit={submit}>
 <h3>{editing?'Reprogramar atención':'Nueva atención'}</h3>
 <label>Paciente<select name="patientId" disabled={!!editing} required value={form.patientId} onChange={change}><option value="">Seleccionar paciente</option>{patients.map(p=><option key={p.id} value={p.id}>{p.firstName} {p.lastName}</option>)}</select></label>
 <label>Profesional<select name="professionalId" disabled={!!editing||!admin} required value={form.professionalId} onChange={change}><option value="">Seleccionar profesional</option>{professionals.map(p=><option key={p.id} value={p.id}>{p.firstName} {p.lastName}</option>)}</select></label>
 <label>Fecha<input name="appointmentDate" type="date" required value={form.appointmentDate} onChange={change}/></label>
 <label>Inicio<input name="appointmentTime" type="time" required value={form.appointmentTime} onChange={change}/></label>
 <label>Duración<select name="durationMinutes" value={form.durationMinutes} onChange={change}>{Array.from({length:12},(_,i)=><option key={i} value={(i+1)*15}>{(i+1)*15} min</option>)}</select></label>
 <label>Motivo<input name="reason" maxLength={500} value={form.reason} onChange={change}/></label>
 <button type="submit" disabled={busy} className="btn-success">Guardar atención</button><button type="button" onClick={()=>setForm(null)}>Cerrar formulario</button></form>}
 <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(240px,1fr))',gap:'12px'}}>{days.map(d=><section key={d} className="card-report" aria-label={dateLabel(d)}><h3 style={{textTransform:'capitalize'}}>{dateLabel(d)}</h3>
 {visible.filter(r=>r.appointmentDate===d).length===0&&<p>Sin atenciones</p>}
 {visible.filter(r=>r.appointmentDate===d).map(r=><article key={r.id} className="appointment-card"><h4>{r.appointmentTime} a {endTime(r)} · {statuses[r.status]}</h4><p>{r.patientFirstName} {r.patientLastName}</p><p>{r.professionalFirstName} {r.professionalLastName}</p><p>{r.reason||'Sin motivo registrado'}</p>
 {r.status==='scheduled'&&<div className="card-actions"><button disabled={busy} onClick={()=>edit(r)}>Reprogramar</button><button disabled={busy} onClick={()=>close(r,'completed')}>Completar atención</button><button disabled={busy} onClick={()=>close(r,'cancelled')}>Cancelar atención</button></div>}</article>)}<button disabled={busy} onClick={()=>begin(d)}>Agendar este día</button></section>)}</div>
 </div>
}
