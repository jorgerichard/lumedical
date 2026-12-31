import React,{useEffect,useState} from 'react';
import {useAuth} from '../context/AuthContext';
import {getProfessionals} from '../services/api';
import {Link} from 'react-router-dom';
import './Onboarding.css';
export default function Onboarding(){
 const {user}=useAuth();const [profile,setProfile]=useState(null);
 const admin=user?.role==='admin';
 useEffect(()=>{let active=true;if(user&&!admin)getProfessionals().then(r=>{if(active)setProfile(r.data[0]||null)}).catch(()=>{if(active)setProfile(null)});return()=>{active=false}},[user,admin]);
 return <section className="page onboarding-home">
  <header><div className="onboarding-kicker">{admin?'Administración':'Mi perfil profesional'}</div><h2>¡Hola, {user?.firstName}!</h2><p>{admin?'Gestiona los profesionales, pacientes de prueba y agenda desde un mismo lugar.':'Consulta tus pacientes y citas asignadas.'}</p></header>
  {!admin&&<section className="onboarding-profile"><strong>Tu cuenta está activa</strong>{profile&&<p>{profile.firstName} {profile.lastName} · {profile.correo}</p>}</section>}
  <nav className="onboarding-home-links" aria-label="Acciones principales">
   {admin&&<Link className="onboarding-link onboarding-primary" to="/clinical-preview?module=pacientes">Agregar paciente de prueba</Link>}
   <Link className="onboarding-link" to="/clinical-preview">Ir a mi aplicación (prueba)</Link>
   {admin&&<Link className="onboarding-link" to="/professionals">Gestionar profesionales e invitaciones</Link>}
   <Link className="onboarding-link" to="/clinical-preview?module=agenda">{admin?'Ver agenda de prueba':'Ver mi agenda'}</Link>
  </nav>
  <p className="onboarding-home-note" role="note"><strong>Modo de prueba:</strong> los casos ficticios se conservan por cuenta. Los expedientes reales están deshabilitados.</p>
 </section>;
}
