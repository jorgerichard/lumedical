import React,{useEffect,useState} from 'react';
import {Link,useNavigate} from 'react-router-dom';
import {API} from '../services/api';
import './Auth.css';

export default function AdminSetup(){
 const [token]=useState(()=>new URLSearchParams(window.location.hash.slice(1)).get('activation')||'');
 const [details,setDetails]=useState(null),[pw,setPw]=useState(''),[repeat,setRepeat]=useState(''),[otp,setOtp]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false),[done,setDone]=useState(false);
 const navigate=useNavigate();
 useEffect(()=>{let active=true;if(token){API.post('/auth/admin-setup-info',{token}).then(r=>{if(active)setDetails(r.data)}).catch(()=>{if(active)setMessage('El enlace no es válido o ya venció.')})}return()=>{active=false}},[token]);
 const submit=async e=>{e.preventDefault();if(pw!==repeat){setMessage('Las contraseñas no coinciden.');return}setBusy(true);try{const r=await API.post('/auth/admin-setup-accept',{token,password:pw,otp});history.replaceState(null,'',window.location.pathname);setDetails({email:r.data.email});setPw('');setRepeat('');setOtp('');setDone(true);setMessage('Tu cuenta ADMIN ha sido activada. Espera el siguiente código de tu autenticador para ingresar.')}catch(err){setMessage(err.response?.data?.mensaje||'No se pudo activar.')}finally{setBusy(false)}};
 return <div className="auth-container"><div className="auth-card"><h1>Kine Total</h1><h2>Activar administrador</h2>
 {message&&<p role="status">{message}</p>}
 {!token&&!done&&<p>Abre el enlace privado enviado a tu correo.</p>}
 {details&&!done&&<form onSubmit={submit}><p>Correo: <strong>{details.email}</strong></p><p>En Microsoft Authenticator o Google Authenticator, agrega una cuenta manual de tipo basada en tiempo (TOTP). Nombre: Kine Total ADMIN. Usa esta clave privada:</p><label>Clave de autenticador<input readOnly value={details.totpSecret} onFocus={e=>e.target.select()}/></label><p>No compartas la clave ni tus códigos. Guarda una copia privada en tu gestor de contraseñas para recuperación.</p>
 <label>Tu contraseña (16 caracteres o más)<input type="password" autoComplete="new-password" minLength={16} maxLength={128} required value={pw} onChange={e=>setPw(e.target.value)}/></label>
 <label>Repetir contraseña<input type="password" autoComplete="new-password" minLength={16} maxLength={128} required value={repeat} onChange={e=>setRepeat(e.target.value)}/></label>
 <label>Código de seis dígitos del autenticador<input type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required value={otp} onChange={e=>setOtp(e.target.value.replace(/\D/g,'').slice(0,6))}/></label>
 <button type="submit" disabled={busy}>Activar ADMIN</button></form>}
 {done?<button type="button" onClick={()=>navigate('/login',{replace:true,state:{email:details.email}})}>Ir a iniciar sesión</button>:<Link to="/login">Volver a iniciar sesión</Link>}</div></div>;
}
