import React,{useState} from 'react';

export const practiceLabels={name:'Nombre',address:'Dirección',rut:'RUT',insurance:'Previsión',diagnosis:'Diagnóstico médico',reason:'Motivo de consulta',medications:'Fármacos'};
const defaults=n=>({name:'Paciente de prueba '+String(n).padStart(3,'0'),address:'Calle de prueba 123',rut:'00.000.00'+n+'-0',insurance:'No informada',diagnosis:'No informado (prueba)',reason:'Consulta ficticia de rehabilitación',medications:'No informados (prueba)'});
export function IntakeForm({record,busy,onSave,children}){
 const [draft,setDraft]=useState(record.intake??defaults(record.case_no)),[confirmed,setConfirmed]=useState(false);
 const edit=(k,v)=>setDraft(old=>({...old,[k]:v}));
 return <form className="practice-clinical-form" onSubmit={e=>{e.preventDefault();if(confirmed&&!busy)onSave(draft)}}>
   <h3>Ficha de ingreso · Solo prueba</h3><p>Usa únicamente nombres, dirección, RUT y antecedentes ficticios. Los datos de pacientes reales todavía no están habilitados.</p>
   <label>Nombre (ficticio)<input aria-label="Nombre ficticio" required maxLength={80} pattern="Paciente (de prueba|ficticio) [0-9]{1,3}" value={draft.name} onChange={e=>edit('name',e.target.value)}/></label>
   <label>Dirección (ficticia)<input aria-label="Dirección ficticia" required maxLength={120} pattern="(Calle|Dirección|Pasaje) (de prueba|ficticia|ficticio) [0-9]{1,4}" value={draft.address} onChange={e=>edit('address',e.target.value)}/></label>
   <label>RUT de prueba<input aria-label="RUT de prueba" readOnly value={draft.rut}/></label>
   <label>Previsión<select aria-label="Previsión" value={draft.insurance} onChange={e=>edit('insurance',e.target.value)}>{['No informada','Fonasa','Isapre','Particular','Otra'].map(v=><option key={v}>{v}</option>)}</select></label>
   {['diagnosis','reason','medications'].map(k=><label key={k}>{practiceLabels[k]}<textarea aria-label={practiceLabels[k]} rows={3} maxLength={k==='diagnosis'?400:600} required value={draft[k]} onChange={e=>edit(k,e.target.value)}/></label>)}
   {children}
   <label className="practice-confirm"><input aria-label="Confirmo datos ficticios" type="checkbox" checked={confirmed} required onChange={e=>setConfirmed(e.target.checked)}/> Confirmo que todos los datos son ficticios.</label>
   <button type="submit" className="btn-primary" disabled={busy||!confirmed}>{busy?'Guardando…':record.stage===0?'Agendar cita de prueba':'Guardar ficha de ingreso'}</button>
 </form>
}
export function EvolutionForm({record,busy,onSave}){
 const [note,setNote]=useState(record.evolution_note??''),[confirmed,setConfirmed]=useState(false);
 return <form className="practice-clinical-form" onSubmit={e=>{e.preventDefault();if(confirmed&&note.trim()&&!busy)onSave(note)}}>
  <h3>Evolución de la atención</h3><p>Describe la evaluación, intervención, respuesta y plan de seguimiento del caso ficticio. Puedes editar mientras el informe no esté cerrado.</p>
  <label>Registro de atención<textarea aria-label="Evolución de prueba" required rows={7} maxLength={4000} placeholder="Escribe aquí la evolución del caso ficticio..." value={note} onChange={e=>setNote(e.target.value)}/></label>
  <small>{note.length}/4000 caracteres · No incluyas datos ni identificadores reales.</small>
  <label className="practice-confirm"><input aria-label="Confirmo datos ficticios" type="checkbox" required checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/> Confirmo que todos los datos son ficticios.</label>
  <button type="submit" className="btn-primary" disabled={busy||!confirmed||!note.trim()}>{record.stage===1?'Registrar atención de prueba':'Guardar cambios de evolución'}</button>
 </form>
}
export function IntakeSummary({record,epicrisis=false}){
 const intake=record.intake;
 return <section className="clinical-preview-case practice-intake-summary"><h3>{epicrisis?'Epicrisis de prueba':'Ficha de ingreso de prueba'}</h3>
 {intake?<dl>{Object.entries(practiceLabels).map(([key,label])=><div key={key}><dt>{label}</dt><dd>{intake[key]}</dd></div>)}</dl>:<p>Ficha aún no registrada (caso anterior).</p>}
 {record.appointment_date&&<p><strong>Fecha de atención:</strong> {record.appointment_date} · {record.appointment_hour}:00</p>}
 {epicrisis&&<><p><strong>Evolución:</strong></p><p className="practice-note-text">{record.evolution_note??'Sin evolución escrita.'}</p><small>{record.stage>=3?'Informe de prueba cerrado · Sin firma clínica.':'Borrador de prueba · Sin firma clínica.'}</small></>}
 </section>
}
