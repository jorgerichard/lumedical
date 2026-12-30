import React,{useEffect,useState} from 'react';
import {Link} from 'react-router-dom';
import {useAuth} from '../context/AuthContext';
import {getPayments,updatePayment} from '../services/api';
import './Pages.css';
const states={pending:'Pendiente',paid:'Recibido',cancelled:'Cancelado'},methods={transfer:'Transferencia',cash:'Efectivo',credit_card:'Tarjeta'};
const money=n=>new Intl.NumberFormat('es-CL',{style:'currency',currency:'CLP'}).format(n);
export default function Payments(){
 const {user}=useAuth(),admin=user?.role==='admin';
 const [rows,setRows]=useState([]),[filter,setFilter]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 const load=async()=>setRows((await getPayments()).data);
 useEffect(()=>{load().catch(()=>setMessage('No se pudieron cargar los pagos.'))},[]);
 const change=async(p,status)=>{if(!window.confirm(status==='paid'?'¿Confirmar que recibiste el pago por fuera del sistema?':'¿Cancelar este registro pendiente?'))return;setBusy(true);try{await updatePayment(p.id,{status});await load();setMessage(status==='paid'?'Pago marcado como recibido.':'Registro cancelado.')}catch(e){setMessage(e.response?.data?.mensaje||'No se pudo actualizar el pago.')}finally{setBusy(false)}};
 const visible=rows.filter(r=>!filter||r.status===filter);
 return <div className="page"><h2>Registro de pagos</h2><p>Registro interno, sin pasarela ni cobros automáticos. Los nuevos pagos se vinculan desde la atención completada.</p><Link to="/appointments">Ir a agenda</Link>{message&&<p role="status">{message}</p>}
 <label>Estado <select value={filter} onChange={e=>setFilter(e.target.value)}><option value="">Todos</option>{Object.entries(states).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
 <div className="cards-container">{visible.map(p=><article className="card-report" key={p.id}><h3>{money(p.amount)} · {states[p.status]}</h3><p>{p.patientFirstName} {p.patientLastName}</p><p>{p.professionalFirstName} {p.professionalLastName}</p><p>{methods[p.paymentMethod]} {p.paymentDate?'· '+p.paymentDate:''}</p><p>{p.appointmentId?'Atención vinculada':'Registro histórico sin vínculo'}</p><p>{p.description}</p>
 {admin&&p.status==='pending'&&<><button disabled={busy} onClick={()=>change(p,'paid')}>Confirmar recibido</button><button disabled={busy} onClick={()=>change(p,'cancelled')}>Cancelar registro</button></>}</article>)}</div>{visible.length===0&&<p>No hay registros para mostrar.</p>}</div>
}
