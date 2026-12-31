import React from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import ProtectedRoute from './components/ProtectedRoute';
import Layout from './components/Layout';
import Login from './pages/Login';
import Register from './pages/Register';
import Dashboard from './pages/Dashboard';
import Onboarding from './pages/Onboarding';
import AdminSetup from './pages/AdminSetup';
import ClinicalPreview from './pages/ClinicalPreview';
import ClinicalCandidate from './pages/ClinicalCandidate';
const clinicalLab=import.meta.env.VITE_CLINICAL_LAB==='1';
const onboarding=import.meta.env.VITE_ONBOARDING_MODE==='1';
import Calendar from './pages/Calendar';
import Appointments from './pages/Appointments';
import Patients from './pages/Patients';
import Evolution from './pages/Evolution';
import Payments from './pages/Payments';
import Reports from './pages/Reports';
import Professionals from './pages/Professionals';
import Treatments from './pages/Treatments';
import Categories from './pages/Categories';
import Configuration from './pages/Configuration';
import Messages from './pages/Messages';
import './App.css';

function App() {
  return (
    <Router>
      {onboarding&&<div role="note" className="kt-demo-banner">Incorporación de profesionales · Sin expedientes clínicos</div>}
      {import.meta.env.VITE_DEMO_MODE==='1'&&<div role="note" className="kt-demo-banner">DEMO · Solo datos ficticios · Sin cobros reales</div>}
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        {onboarding&&<Route path="/admin-setup" element={<AdminSetup/>}/>}

        <Route
          element={
            <ProtectedRoute>
              <Layout />
            </ProtectedRoute>
          }
        >
          <Route path="/dashboard" element={clinicalLab?<ClinicalCandidate/>:onboarding?<Onboarding/>:<Dashboard />} />
          {clinicalLab&&<Route path="/clinical-candidate" element={<ProtectedRoute allowedRoles={['admin','kinesiologo']}><ClinicalCandidate/></ProtectedRoute>}/>}
          {onboarding&&<Route path="/clinical-preview" element={<ProtectedRoute allowedRoles={['admin','kinesiologo']}><ClinicalPreview/></ProtectedRoute>}/>}
{!onboarding&&<Route path="/calendar" element={<Calendar />} />}
{!onboarding&&<Route path="/appointments" element={<Appointments />} />}
{!onboarding&&<Route path="/patients" element={<Patients />} />}
          <Route path="/professionals" element={<ProtectedRoute allowedRoles={['admin']}><Professionals /></ProtectedRoute>} />
{!onboarding&&<Route path="/evolution" element={<Evolution />} />}
{!onboarding&&<Route path="/payments" element={<Payments />} />}
{!onboarding&&<Route path="/reports" element={<ProtectedRoute allowedRoles={['admin','kinesiologo']}><Reports /></ProtectedRoute>} />}
{!onboarding&&<Route path="/treatments" element={<Treatments />} />}
{!onboarding&&<Route path="/categories" element={<ProtectedRoute allowedRoles={['admin']}><Categories /></ProtectedRoute>} />}
{!onboarding&&<Route path="/messages" element={<Messages />} />}
{!onboarding&&<Route path="/configuration" element={<ProtectedRoute allowedRoles={['admin']}><Configuration /></ProtectedRoute>} />}
        </Route>

        <Route path="/" element={<Navigate to="/login" replace />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    </Router>
  );
}

export default App;
