import React from 'react';
import { Link } from 'react-router-dom';
import './Auth.css';
export default function Register() {
  return <div className="auth-container"><div className="auth-card">
    <h1> Kine Total</h1><h2>Acceso por invitación</h2>
    <p>Por seguridad, las cuentas se habilitan mediante el administrador de Kine Total.</p>
    <Link to="/login">Volver a iniciar sesión</Link>
  </div></div>;
}
