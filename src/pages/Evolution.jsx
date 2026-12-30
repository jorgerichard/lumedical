import React,{useEffect,useState} from 'react';
import {Link} from 'react-router-dom';
import {getEvolutions} from '../services/api';
import './Pages.css';
export default function Evolution(){
 const [rows,setRows]=useState([]),[message,setMessage]=useState('');
 useEffect(()=>{getEvolutions().then(r=>setRows(r.data)).catch(()=>setMessage('No se pudieron cargar las evoluciones.'))},[]);
 return <div className="page"><h2>Evolución clínica</h2><p>Consulta las evoluciones de tus atenciones autorizadas. Documenta las nuevas evoluciones desde la agenda.</p><Link to="/appointments">Ir a agenda</Link>{message&&<p role="status">{message}</p>}
 <div className="cards-container">{rows.map(r=><article className="card-report" key={r.id}><h3>{r.patientFirstName} {r.patientLastName}</h3><p>{r.professionalFirstName} {r.professionalLastName} · {r.evolutionDate}</p><p>{r.appointmentId?'Atención vinculada · registro finalizado':'Registro histórico sin vínculo'}</p><details><summary>Ver evolución clínica</summary><p style={{whiteSpace:'pre-wrap'}}>{r.notes}</p>{r.appointmentId&&<><h4>Tratamiento realizado</h4><p style={{whiteSpace:'pre-wrap'}}>{r.treatmentPerformed}</p><h4>Plan de seguimiento</h4><p style={{whiteSpace:'pre-wrap'}}>{r.followupPlan||'No consignado'}</p></>}</details></article>)}</div>{rows.length===0&&!message&&<p>Sin evoluciones registradas.</p>}</div>
}
