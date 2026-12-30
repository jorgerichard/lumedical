import React,{useState} from 'react';
import { Link } from 'react-router-dom';
import {acceptInvitation} from '../services/api';
import './Auth.css';
export default function Register() {
 const [token]=useState(()=>new URLSearchParams(window.location.hash.slice(1)).get('invitation')||'');
 const [password,setPassword]=useState(''),[repeat,setRepeat]=useState(''),[message,setMessage]=useState(''),[done,setDone]=useState(false),[busy,setBusy]=useState(false);
 const submit=async e=>{e.preventDefault();if(password!==repeat){setMessage('Las contraseñas no coinciden.');return;}setBusy(true);try{await acceptInvitation(token,password);setDone(true);setPassword('');setRepeat('');history.replaceState(null,'',window.location.pathname);setMessage('Cuenta activada. Ya puedes iniciar sesión.');}catch(e){setMessage(e.response?.data?.mensaje||'No se pudo activar la cuenta.');}finally{setBusy(false)}};
 return <div className="auth-container"><div className="auth-card">
   <h1>Kine Total</h1><h2>Acceso por invitación</h2>
   {token&&!done?<form onSubmit={submit}>
     <p>Define tu contraseña personal. La invitación es de un solo uso.</p>
     <label>Contraseña<input aria-label="Nueva contraseña" type="password" autoComplete="new-password" minLength={12} maxLength={128} required value={password} onChange={e=>setPassword(e.target.value)}/></label>
     <label>Repetir contraseña<input aria-label="Repetir contraseña" type="password" autoComplete="new-password" minLength={12} maxLength={128} required value={repeat} onChange={e=>setRepeat(e.target.value)}/></label>
     <button disabled={busy} type="submit">Activar cuenta</button>
   </form>:!done?<p>Por seguridad, solicita una invitación al administrador de Kine Total.</p>:null}
   {message&&<p role="status">{message}</p>}
   <Link to="/login">Volver a iniciar sesión</Link>
 </div></div>;
}
