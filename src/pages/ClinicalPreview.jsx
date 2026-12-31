import React,{useState} from 'react';
import {Link} from 'react-router-dom';
import {useAuth} from '../context/AuthContext';
import './Dashboard.css';
import './ClinicalPreview.css';

const modules=['Agenda','Pacientes','Evolución','Informes','Pagos'];
const status=['Pendiente','Atención registrada','Informe de prueba cerrado','Pago de prueba registrado','Pago de prueba confirmado'];

// Deliberately isolated simulation: fixed synthetic records, no input of personal
// information, no API, no browser storage. Unmount/logout discards all changes.
export function ClinicalExercise({admin=false}) {
  const [module,setModule]=useState('Agenda');
  const [step,setStep]=useState(0);
  const [booked,setBooked]=useState(false);
  function move(expected,next){setStep(current=>current===expected?next:current)}
  const stage=booked?status[step]:'Sin cita';
  return <section className="dashboard-page clinical-preview">
    <div className="dashboard-header"><div><div className="dashboard-eyebrow">MI APLICACIÓN · MODO PRUEBA</div><h2>Gestión clínica</h2><p>Practica el flujo de atención con un caso ficticio.</p></div></div>
    <div className="clinical-preview-notice" role="note"><strong>Solo simulación.</strong> No ingreses datos de pacientes reales. Los cambios no se guardan ni generan cobros; se reinician al salir.</div>
    <div className="summary-grid">
      {[['Pacientes de prueba','1'],['Citas agendadas',booked?'1':'0'],['Informes cerrados',step>=2?'1':'0'],['Pagos confirmados',step===4?'$30.000':'$0']].map(([label,value])=><div className="summary-card" key={label}><h3>{label}</h3><strong>{value}</strong></div>)}
    </div>
    <nav className="clinical-preview-tabs" aria-label="Módulos de demostración">{modules.map(name=><button key={name} type="button" aria-pressed={name===module} onClick={()=>setModule(name)}>{name}</button>)}</nav>
    <section className="dashboard-next clinical-preview-module" aria-label={module}>
      <h3>{module}</h3>
      <div className="clinical-preview-case"><strong>Paciente de prueba 001</strong><small>Identidad ficticia · Sin RUT ni datos de contacto</small></div>
      {module==='Agenda'&&<><p>Cita de ejemplo: 10:00 · 45 min · Atención domiciliaria</p><p>Estado: <strong>{stage}</strong></p>{!booked&&<button type="button" className="btn-primary" onClick={()=>setBooked(true)}>Agendar cita de prueba</button>}{booked&&step===0&&<button type="button" className="btn-primary" onClick={()=>setModule('Evolución')}>Ir a evolución</button>}</>}
      {module==='Pacientes'&&<><p>Ficha ficticia de rehabilitación musculoesquelética. Este caso no contiene información personal.</p><button type="button" className="btn-primary" onClick={()=>setModule('Agenda')}>Ver agenda de prueba</button></>}
      {module==='Evolución'&&<><p>Ejemplo: movilidad activa y ejercicios terapéuticos supervisados.</p>{!booked?<p>Agenda primero la cita de prueba.</p>:step===0?<button type="button" className="btn-primary" onClick={()=>move(0,1)}>Registrar atención de prueba</button>:<p>Atención registrada (simulación).</p>}{step>=1&&<button type="button" className="btn-primary" onClick={()=>setModule('Informes')}>Ir a informes</button>}</>}
      {module==='Informes'&&<><p>Informe ficticio de evolución · Sin firma clínica.</p>{step<1?<p>Registra la atención primero.</p>:step===1?<button type="button" className="btn-primary" onClick={()=>move(1,2)}>Cerrar informe de prueba</button>:<p>Informe de prueba cerrado.</p>}{step>=2&&<button type="button" className="btn-primary" onClick={()=>setModule('Pagos')}>Ir a pagos</button>}</>}
      {module==='Pagos'&&<><p>Monto simulado: $30.000 CLP. No se realiza ninguna transacción.</p>{step<2?<p>Cierra el informe de prueba primero.</p>:step===2?<button type="button" className="btn-primary" onClick={()=>move(2,3)}>Registrar pago de prueba</button>:step===3?<><p>Pago pendiente de confirmación ADMIN.</p>{admin&&<button type="button" className="btn-primary" onClick={()=>move(3,4)}>Confirmar pago de prueba</button>}</>:<p>Pago confirmado (simulación).</p>}</>}
      <div role="status" className="clinical-preview-stage">Estado del caso: {stage}</div>
    </section>
    <div className="clinical-preview-footer"><button type="button" className="dashboard-refresh" onClick={()=>{setBooked(false);setStep(0);setModule('Agenda')}}>Reiniciar prueba</button><Link to="/dashboard" className="dashboard-refresh">Volver a {admin?'administración':'mi perfil'}</Link></div>
  </section>
}
export default function ClinicalPreview(){
  const {user}=useAuth();
  return <ClinicalExercise key={user?.id??user?.email??'current-account'} admin={user?.role==='admin'}/>;
}
