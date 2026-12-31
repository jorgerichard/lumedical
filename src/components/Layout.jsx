import React,{useEffect,useRef,useState} from 'react';
import {NavLink,Outlet,useLocation,useNavigate} from 'react-router-dom';
import './Layout.css';
import {useAuth} from '../context/AuthContext';

const paths={
 home:'M3 10.5 12 3l9 7.5V21H3z M9 21v-7h6v7',
 agenda:'M5 3v3m14-3v3M3 9h18M4 5h16a1 1 0 0 1 1 1v14H3V6a1 1 0 0 1 1-1z',
 people:'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m10-14a3 3 0 1 1-6 0 3 3 0 0 1 6 0m6 6a3 3 0 1 0 0-6m4 14v-2a4 4 0 0 0-3-4',
 records:'M5 3h10l4 4v14H5z M14 3v5h5 M8 12h8m-8 4h8',
 money:'M12 2v20m5-16H9a3 3 0 1 0 0 6h6a3 3 0 1 1 0 6H7',
 menu:'M4 6h16M4 12h16M4 18h16',
 close:'M6 6l12 12M18 6 6 18',
 logout:'M10 17l5-5-5-5m5 5H3m10-9h8v18h-8'
};
function Icon({name}){return <svg className="kt-icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]||paths.records}/></svg>}
const onboarding=import.meta.env.VITE_ONBOARDING_MODE==='1';
const mobileQuery='(max-width: 900px)';
export default function Layout(){
 const {user,logout}=useAuth();const navigate=useNavigate(),location=useLocation();
 const [menuOpen,setMenuOpen]=useState(false),[mobile,setMobile]=useState(()=>typeof window!=='undefined'&&window.matchMedia(mobileQuery).matches);
 const menuRef=useRef(null),toggleRef=useRef(null),closeRef=useRef(null);
 const admin=user?.role==='admin',professional=['medico','kinesiologo','quiropractico','enfermera'].includes(user?.role);
 useEffect(()=>{const query=window.matchMedia(mobileQuery);const listener=e=>{setMobile(e.matches);if(!e.matches)setMenuOpen(false)};query.addEventListener('change',listener);return()=>query.removeEventListener('change',listener)},[]);
 useEffect(()=>{setMenuOpen(false)},[location.pathname]);
 useEffect(()=>{if(!mobile||!menuOpen)return;const old=document.body.style.overflow;document.body.style.overflow='hidden';closeRef.current?.focus();const key=e=>{if(e.key==='Escape'){e.preventDefault();setMenuOpen(false);toggleRef.current?.focus();return}if(e.key==='Tab'){const list=Array.from(menuRef.current?.querySelectorAll('a[href],button:not([disabled])')||[]);if(!list.length)return;const first=list[0],last=list[list.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}}};document.addEventListener('keydown',key);return()=>{document.body.style.overflow=old;document.removeEventListener('keydown',key)}},[mobile,menuOpen]);
 const close=()=>{setMenuOpen(false);toggleRef.current?.focus()};
 const logoutNow=async()=>{try{await logout();setMenuOpen(false);navigate('/login')}catch{window.alert('No se confirmó el cierre de sesión. Inténtalo nuevamente.')}};
 const link=(to,label,icon)=> {const target=new URL(to,window.location.origin);const prof=new URLSearchParams(location.search).get('professional');if(admin&&prof&&target.pathname==='/clinical-preview')target.searchParams.set('professional',prof);const destination=target.pathname+target.search;return <NavLink key={to} to={destination} className={to.startsWith('/clinical-preview')?()=>location.pathname+location.search===destination?'active':'':undefined} onClick={()=>setMenuOpen(false)}><Icon name={icon}/><span>{label}</span></NavLink>};
 const title=({'/clinical-preview':'Mi aplicación · Prueba','/dashboard':'Inicio','/calendar':'Agenda','/appointments':'Agenda','/patients':'Pacientes','/professionals':'Profesionales','/evolution':'Evolución clínica','/payments':'Pagos','/reports':'Informes clínicos','/treatments':'Tratamientos'})[location.pathname]||'Sistema clínico';
 return <div className="kt-shell">
 {mobile&&menuOpen&&<button type="button" className="kt-backdrop" aria-label="Cerrar menú" onClick={close}/>}
 <aside id="kt-menu" ref={menuRef} className={'kt-drawer'+(menuOpen?' is-open':'')} aria-label="Menú principal" aria-hidden={mobile&&!menuOpen?true:undefined} role={mobile&&menuOpen?'dialog':undefined} aria-modal={mobile&&menuOpen?true:undefined}>
   <div className="kt-drawer-head"><div className="kt-brand"><span className="kt-brand-mark">KT</span><div><strong>Kine Total</strong><small>Gestión clínica</small></div></div><button ref={closeRef} type="button" className="kt-close" aria-label="Cerrar menú" onClick={close}><Icon name="close"/></button></div>
   <nav className="kt-nav" aria-label="Módulos">
     {onboarding?<>{link('/dashboard','Inicio','home')}{link('/clinical-preview','Mi aplicación (prueba)','agenda')}{link('/clinical-preview?module=agenda','Agenda','agenda')}{link('/clinical-preview?module=pacientes','Pacientes','people')}{link('/clinical-preview?module=evolucion','Evolución clínica','records')}{link('/clinical-preview?module=informes','Informes clínicos','records')}{link('/clinical-preview?module=pagos','Pagos','money')}{admin&&link('/professionals','Profesionales','people')}</>:<><p className="kt-group">Atención</p>{link('/dashboard','Inicio','home')}{link('/appointments','Agenda','agenda')}
     {(admin||professional)&&<>{link('/patients','Pacientes','people')}{link('/evolution','Evolución clínica','records')}{link('/treatments','Tratamientos','records')}</>}
     {(admin||user?.role==='kinesiologo')&&link('/reports','Informes clínicos','records')}
     {(admin||professional)&&<><p className="kt-group">Gestión</p>{admin&&link('/professionals','Profesionales','people')}{link('/payments','Pagos','money')}</>}
     <p className="kt-group">Próximamente</p><span className="kt-pending">Mensajería, categorías y configuración</span></>}
   </nav>
   <div className="kt-drawer-footer"><div className="kt-account"><span>{user?.firstName?.[0]||'U'}{user?.lastName?.[0]||''}</span><div><strong>{user?.firstName||'Usuario'}</strong><small>{admin?'Administrador':professional?'Profesional':user?.role}</small></div></div><button type="button" className="kt-logout" onClick={logoutNow}><Icon name="logout"/>Cerrar sesión</button></div>
 </aside>
 <div className="kt-workspace">
   <header className="kt-topbar"><button ref={toggleRef} className="kt-toggle" type="button" aria-label="Abrir menú" aria-expanded={mobile&&menuOpen} aria-controls="kt-menu" onClick={()=>setMenuOpen(v=>!v)}><Icon name="menu"/></button><div className="kt-page-name"><small>Kine Total</small><h1>{title}</h1></div><span className="kt-role">{admin?'ADMIN':'PRO'}</span></header>
   <main id="kt-content" className="kt-main"><Outlet/></main>
   {mobile&&<nav className="kt-bottom" aria-label="Navegación rápida">{link('/dashboard','Inicio','home')}{onboarding?<>{link('/clinical-preview?module=agenda','Agenda','agenda')}{link('/clinical-preview?module=pacientes','Pacientes','people')}</>:<>{link('/appointments','Agenda','agenda')}{link('/patients','Pacientes','people')}</>}<button type="button" className={menuOpen?'active':''} onClick={()=>setMenuOpen(v=>!v)} aria-expanded={menuOpen} aria-controls="kt-menu" aria-label="Más opciones"><Icon name="menu"/><span>Más</span></button></nav>}
 </div>
 </div>
}
