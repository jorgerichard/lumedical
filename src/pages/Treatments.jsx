import React,{useState,useEffect} from 'react';
import {getEvolutions} from '../services/api';
import {Link} from 'react-router-dom';
import './Pages.css';
export default function Treatments(){
 const [rows,setRows]=useState([]),[error,setError]=useState('');
 useEffect(()=>{getEvolutions().then(r=>setRows(r.data.filter(x=>x.appointmentId))).catch(()=>setError('No se pudieron consultar los tratamientos.'))},[]);
 return <div className="page"><h2>Tratamientos realizados</h2><p>Registro clínico vinculado a cada atención completada. El catálogo de prestaciones sigue pendiente.</p><Link to="/appointments">Ir a agenda</Link>{error&&<p role="status">{error}</p>}{rows.length===0&&!error&&<p>No hay tratamientos documentados.</p>}
 <div className="cards-container">{rows.map(r=><article key={r.id} className="card-report"><h3>{r.patientFirstName} {r.patientLastName}</h3><p>{r.evolutionDate} · {r.professionalFirstName} {r.professionalLastName}</p><h4>Tratamiento realizado</h4><p style={{whiteSpace:'pre-wrap'}}>{r.treatmentPerformed}</p><h4>Seguimiento</h4><p style={{whiteSpace:'pre-wrap'}}>{r.followupPlan||'Sin seguimiento consignado'}</p></article>)}</div></div>
}
