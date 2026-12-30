import React,{useState} from 'react';
import { Link,useNavigate } from 'react-router-dom';
import {useAuth} from '../context/AuthContext';
import {acceptInvitation} from '../services/api';
import './Auth.css';
export default function Register() {
 const [token]=useState(()=>new URLSearchParams(window.location.hash.slice(1)).get('invitation')||'');
 const [password,setPassword]=useState(''),[repeat,setRepeat]=useState(''),[message,setMessage]=useState(''),[email,setEmail]=useState(''),[done,setDone]=useState(false),[busy,setBusy]=useState(false);
 const onboarding=import.meta.env.VITE_ONBOARDING_MODE==='1';const [privacyAccepted,setPrivacyAccepted]=useState(false);
 const {user,logout,initializing}=useAuth(),navigate=useNavigate();
 const submit=async e=>{e.preventDefault();if(password!==repeat){setMessage('Las contraseñas no coinciden.');return;}setBusy(true);try{const {data}=await acceptInvitation(token,password,privacyAccepted);setEmail(data.email);setDone(true);setPassword('');setRepeat('');history.replaceState(null,'',window.location.pathname);setMessage('Cuenta activada. Ya puedes iniciar sesión.');}catch(e){setMessage(e.response?.data?.mensaje||'No se pudo activar la cuenta.');}finally{setBusy(false)}};
 const enter=async()=>{setBusy(true);try{if(user)await logout();navigate('/login',{replace:true,state:{email}})}catch{setMessage('No se pudo cerrar la sesión anterior. Vuelve a intentar.')}finally{setBusy(false)}};
 return <div className="auth-container"><div className="auth-card">
   <h1>Kine Total</h1><h2>Acceso por invitación</h2>
   {token&&!done?<form onSubmit={submit}>
     <p>Define tu contraseña personal (mínimo 12 caracteres). La invitación es de un solo uso.</p>
     <label>Contraseña<input aria-label="Nueva contraseña" type="password" autoComplete="new-password" minLength={12} maxLength={128} required value={password} onChange={e=>setPassword(e.target.value)}/></label>
     <label>Repetir contraseña<input aria-label="Repetir contraseña" type="password" autoComplete="new-password" minLength={12} maxLength={128} required value={repeat} onChange={e=>setRepeat(e.target.value)}/></label>
      {onboarding&&<label><input type="checkbox" required checked={privacyAccepted} onChange={e=>setPrivacyAccepted(e.target.checked)}/> Confirmo que he leído el aviso de incorporación: Kine Total utilizará mis datos de identificación y contacto para gestionar mi acceso profesional. No se habilita aún información de pacientes. Puedo solicitar corrección o retiro de acceso al administrador.</label>}
     <button disabled={busy} type="submit">Activar cuenta</button>
   </form>:!done?<p>Para activar tu cuenta, abre el enlace privado que te entregue el administrador de Kine Total. Si ya tienes una cuenta activa, inicia sesión.</p>:null}
   {message&&<p role="status">{message}</p>}
   {done?<><p>Correo de acceso: <strong>{email}</strong></p><button type="button" onClick={enter} disabled={busy||initializing}>{user?'Cerrar sesión actual e ingresar':'Ir a iniciar sesión'}</button></>:<Link to="/login">Volver a iniciar sesión</Link>}
 </div></div>;
}
