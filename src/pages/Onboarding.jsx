import React,{useEffect,useState} from 'react';
import {useAuth} from '../context/AuthContext';
import {getProfessionals} from '../services/api';
import {Link} from 'react-router-dom';
export default function Onboarding(){
 const {user}=useAuth();const [profile,setProfile]=useState(null);
 useEffect(()=>{if(user?.role!=='admin')getProfessionals().then(r=>setProfile(r.data[0]||null)).catch(()=>setProfile(null))},[user]);
 return <section className="page"><h2>Incorporación profesional</h2><p>Bienvenido, {user?.firstName}. Esta cuenta es independiente de la demostración.</p>
 {user?.role==='admin'?<Link className="btn-primary" to="/professionals">Gestionar profesionales e invitaciones</Link>:<><p>Tu cuenta está activa.</p>{profile&&<p>Perfil: {profile.firstName} {profile.lastName} · {profile.correo}</p>}</>}
 <p role="note">Los módulos clínicos, pacientes e información de pagos permanecerán cerrados mientras validamos el almacenamiento y la seguridad de los datos clínicos.</p></section>;
}
