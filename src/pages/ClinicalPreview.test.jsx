import React,{act} from 'react';
import {beforeEach,afterEach,test,expect,vi} from 'vitest';
import {createRoot} from 'react-dom/client';
import {MemoryRouter} from 'react-router-dom';
import ClinicalPreview from './ClinicalPreview';
import {useAuth} from '../context/AuthContext';
vi.mock('../context/AuthContext',()=>({useAuth:vi.fn()}));
let root,container;
beforeEach(()=>{global.IS_REACT_ACT_ENVIRONMENT=true;container=document.createElement('div');document.body.append(container);root=createRoot(container)});
afterEach(()=>{act(()=>root.unmount());container.remove();vi.clearAllMocks()});
function render(id,role){useAuth.mockReturnValue({user:{id,role}});act(()=>root.render(<MemoryRouter><ClinicalPreview/></MemoryRouter>))}
function click(label){const b=[...container.querySelectorAll('button')].find(x=>x.textContent===label);expect(b).toBeTruthy();act(()=>b.click())}
test('admin recorre agenda, evolución, informe y pago sin red ni almacenamiento',()=>{
 const network=vi.spyOn(global,'fetch');const storage=vi.spyOn(Storage.prototype,'setItem');
 render('a','admin');
 expect(container.querySelector('input,textarea')).toBeNull();
 click('Agendar cita de prueba');click('Ir a evolución');click('Registrar atención de prueba');
 click('Ir a informes');click('Cerrar informe de prueba');click('Ir a pagos');
 click('Registrar pago de prueba');click('Confirmar pago de prueba');
 expect(container.textContent).toContain('Pago de prueba confirmado');
 expect(container.textContent).toContain('$30.000');
 expect(network).not.toHaveBeenCalled();expect(storage).not.toHaveBeenCalled();
 network.mockRestore();storage.mockRestore();
 click('Reiniciar prueba');expect(container.textContent).toContain('Sin cita');
});
test('profesional registra pago pero no lo puede confirmar',()=>{
 render('b','kinesiologo');click('Agendar cita de prueba');click('Ir a evolución');click('Registrar atención de prueba');
 click('Ir a informes');click('Cerrar informe de prueba');click('Ir a pagos');click('Registrar pago de prueba');
 expect(container.textContent).toContain('Pago pendiente de confirmación ADMIN');
 expect(container.textContent).not.toContain('Confirmar pago de prueba');
});
test('cambiar de cuenta no conserva la simulación de otra',()=>{
 render('a','admin');click('Agendar cita de prueba');
 expect(container.textContent).toContain('Estado del caso: Pendiente');
 render('b','kinesiologo');expect(container.textContent).toContain('Estado del caso: Sin cita');
 expect(container.querySelector('a').textContent).toContain('mi perfil');
});
test('no permite saltar etapas de la atención',()=>{
 render('a','admin');click('Informes');expect(container.textContent).toContain('Registra la atención primero');
 expect(container.textContent).not.toContain('Cerrar informe de prueba');
 click('Pagos');expect(container.textContent).toContain('Cierra el informe de prueba primero');
 expect(container.textContent).not.toContain('Registrar pago de prueba');
});
