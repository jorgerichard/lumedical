import React,{useEffect,useState} from 'react';
import {getReports,createReport,updateReport,downloadReportPdf,getPatients,getProfile} from '../services/api';
import './Pages.css';
const empty={patientId:'',reportName:'',reportType:'evolution',startDate:'',endDate:'',description:''};
const kinds={assessment:'Evaluación inicial',evolution:'Informe de evolución',discharge:'Informe de alta'};
export default function Reports(){
 const [role,setRole]=useState(''),[reports,setReports]=useState([]),[patients,setPatients]=useState([]),[form,setForm]=useState(null),[id,setId]=useState(null),[msg,setMsg]=useState(''),[busy,setBusy]=useState(false);
 const load=async()=>{const [r,p,u]=await Promise.all([getReports(),getPatients(),getProfile()]);setReports(r.data);setPatients(p.data);setRole(u.data.user.role)};
 useEffect(()=>{load().catch(()=>setMsg('No se pudieron cargar los informes.'))},[]);
 const change=e=>setForm({...form,[e.target.name]:e.target.value});
 const submit=async e=>{e.preventDefault();setBusy(true);try{if(id)await updateReport(id,form);else await createReport(form);setForm(null);setId(null);await load();setMsg('Borrador guardado.');}catch(e){setMsg(e.response?.data?.mensaje||'No se pudo guardar el informe.')}finally{setBusy(false)}};
 const finalize=async r=>{if(!window.confirm('¿Finalizar el informe? Después no se podrá editar ni eliminar.'))return;setBusy(true);try{await updateReport(r.id,{status:'final'});await load();setMsg('Informe finalizado.');}catch(e){setMsg(e.response?.data?.mensaje||'No se pudo finalizar.')}finally{setBusy(false)}};
 const download=async r=>{setBusy(true);try{const res=await downloadReportPdf(r.id);if(res.data.type!=='application/pdf')throw Error('Documento inválido');const url=URL.createObjectURL(res.data);const link=document.createElement('a');link.href=url;link.download='informe-kine-total-'+r.id+'.pdf';document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);setMsg('Informe PDF descargado.');}catch(e){setMsg('No se pudo descargar el informe PDF.')}finally{setBusy(false)}};
 return <div className="page"><h2>Informes clínicos</h2>
 <p>{role==='admin'?'Consulta de informes del equipo. La autoría clínica corresponde al kinesiólogo asignado.':'Registra la evaluación, evolución o alta de tus pacientes asignados.'}</p>
 {msg&&<p className="status-message" role="status">{msg}</p>}
 {role==='kinesiologo'&&!form&&<button className="btn-primary" onClick={()=>{setId(null);setForm({...empty})}}>+ Nuevo informe</button>}
 {form&&<form className="form-container" onSubmit={submit}>
 <label>Paciente<select name="patientId" required disabled={!!id} value={form.patientId} onChange={change}><option value="">Selecciona paciente</option>{patients.map(p=><option key={p.id} value={p.id}>{p.firstName} {p.lastName}</option>)}</select></label>
 <label>Nombre<input name="reportName" required maxLength={200} value={form.reportName} onChange={change}/></label>
 <label>Tipo<select name="reportType" required value={form.reportType} onChange={change}>{Object.entries(kinds).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
 <label>Desde<input type="date" name="startDate" required value={form.startDate} onChange={change}/></label>
 <label>Hasta<input type="date" name="endDate" required min={form.startDate} value={form.endDate} onChange={change}/></label>
 <label>Contenido clínico<textarea name="description" rows={10} required maxLength={12000} value={form.description} onChange={change}/></label>
 <button disabled={busy} type="submit" className="btn-success">Guardar borrador</button><button type="button" onClick={()=>{setForm(null);setId(null)}}>Cancelar</button></form>}
 <div className="cards-container">{reports.map(r=><article key={r.id} className="card-report">
 <h3>{r.reportName}</h3><p>{kinds[r.reportType]} · {r.status==='final'?'Finalizado':'Borrador'}</p><p>Paciente: {r.patientFirstName} {r.patientLastName}</p><p>Autor: {r.professionalFirstName} {r.professionalLastName}</p><p>Período: {r.startDate} al {r.endDate}</p>
 <details><summary>Ver contenido clínico</summary><p style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{r.description}</p></details>
 {r.status==='final'&&<button disabled={busy} onClick={()=>download(r)}>Descargar PDF</button>}
 {role==='kinesiologo'&&r.status==='draft'&&!form&&<><button disabled={busy} onClick={()=>{setId(r.id);setForm(Object.fromEntries(Object.keys(empty).map(k=>[k,r[k]])))}}>Editar borrador</button><button disabled={busy} onClick={()=>finalize(r)}>Finalizar informe</button></>}
 </article>)}</div></div>
}
