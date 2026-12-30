import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import ProtectedRoute from './ProtectedRoute';
import { useAuth } from '../context/AuthContext';
jest.mock('../context/AuthContext', () => ({ useAuth: jest.fn() }));
let container, root;
beforeEach(() => { global.IS_REACT_ACT_ENVIRONMENT = true; container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container); });
afterEach(() => { act(() => root.unmount()); container.remove(); jest.clearAllMocks(); });
function render(auth, roles) {
  useAuth.mockReturnValue(auth);
  act(() => root.render(<MemoryRouter initialEntries={['/protected']} future={{v7_startTransition:true,v7_relativeSplatPath:true}}><Routes>
    <Route path="/protected" element={<ProtectedRoute allowedRoles={roles}><div>contenido protegido</div></ProtectedRoute>}/>
    <Route path="/login" element={<div>login</div>}/>
    <Route path="/dashboard" element={<div>dashboard</div>}/>
  </Routes></MemoryRouter>));
  return container.textContent;
}
test('espera inicialización', () => expect(render({initializing:true})).toContain('Cargando sesión'));
test('anónimo redirigido', () => expect(render({initializing:false})).toBe('login'));
test('token sin usuario redirigido', () => expect(render({token:'test'})).toBe('login'));
test('usuario sin token redirigido', () => expect(render({user:{role:'admin'}})).toBe('login'));
test('rol autorizado renderiza', () => expect(render({token:'test',user:{role:'admin'}},['admin'])).toBe('contenido protegido'));
test('rol no autorizado redirigido', () => expect(render({token:'test',user:{role:'kinesiologo'}},['admin'])).toBe('dashboard'));
