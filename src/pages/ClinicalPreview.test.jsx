import React,{act} from 'react';
import {beforeEach,afterEach,test,expect,vi} from 'vitest';
import {createRoot} from 'react-dom/client';
import {MemoryRouter} from 'react-router-dom';
import ClinicalPreview from './ClinicalPreview';
import {useAuth} from '../context/AuthContext';
import {getPractice,updatePractice} from '../services/api';
vi.mock('../context/AuthContext',()=>({useAuth:vi.fn()}));
vi.mock('../services/api',()=>({getPractice:vi.fn(),updatePractice:vi.fn()}));
let root,container,account,db;
beforeEach(()=>{global.IS_REACT_ACT_ENVIRONMENT=true;container=document.createElement('div');document.body.append(container);root=createRoot(container);db={};getPractice.mockImplementation(async p=>({data:{cases:db[p||account]||[]}}));updatePractice.mockImplementation(async(p,b)=>{const key=p||account;let rows=db[key]||[];const stage={book:1,care:2,report:3,payment:4,confirm:5}[b.action];db[key]=[...rows.filter(r=>r.case_no!==b.caseNo),...(stage?[{case_no:b.caseNo,stage,appointment_date:'2027-01-03',appointment_hour:10}]:[])];return {data:{cases:db[key]}}})});
afterEach(()=>{act(()=>root.unmount());container.remove();vi.clearAllMocks()});
async function render(id,role,path='/clinical-preview'){account=id;useAuth.mockReturnValue({user:{id,role}});await act(async()=>root.render(<MemoryRouter initialEntries={[path]} key={id+path}><ClinicalPreview/></MemoryRouter>))}
async function click(label){const b=[...container.querySelectorAll('button')].find(x=>x.textContent===label);expect(b).toBeTruthy();await act(async()=>b.click())}
test('admin completa flujo y carga su prueba persistida al volver',async()=>{
 await render('a','admin');await click('Agendar cita de prueba');await click('Ir a evolución');await click('Registrar atención de prueba');await click('Ir a informes');await click('Cerrar informe de prueba');await click('Ir a pagos');await click('Registrar pago de prueba');await click('Confirmar pago de prueba');
 expect(container.textContent).toContain('Pago de prueba confirmado');expect(container.textContent).toContain('$30.000');
 await render('b','kinesiologo');expect(container.textContent).toContain('Estado del caso: Sin cita');
 await render('a','admin','/clinical-preview?module=pagos');expect(container.textContent).toContain('Pago de prueba confirmado');
});
test('profesional registra pago pero no puede confirmarlo',async()=>{
 await render('b','kinesiologo');await click('Agendar cita de prueba');await click('Ir a evolución');await click('Registrar atención de prueba');await click('Ir a informes');await click('Cerrar informe de prueba');await click('Ir a pagos');await click('Registrar pago de prueba');
 expect(container.textContent).toContain('Pago pendiente de confirmación ADMIN');expect(container.textContent).not.toContain('Confirmar pago de prueba');
});
test('no permite saltar etapas ni enviar texto libre',async()=>{
 await render('a','admin');await click('Informes');expect(container.textContent).toContain('Registra la atención primero');expect(container.textContent).not.toContain('Cerrar informe de prueba');await click('Pagos');expect(container.textContent).toContain('Cierra el informe de prueba primero');expect(container.querySelector('textarea,input[type=text]')).toBeNull();
});
test('vista ADMIN permite confirmar el pago del profesional, no modificar sus citas',async()=>{
 db.p=[{case_no:1,stage:4,appointment_date:'2027-01-03',appointment_hour:10}];await render('a','admin','/clinical-preview?professional=p&module=pagos');await click('Confirmar pago de prueba');
 expect(updatePractice).toHaveBeenCalledWith('p',{caseNo:1,action:'confirm'});await click('Agenda');expect(container.textContent).not.toContain('Reiniciar caso de prueba');
 await render('b','kinesiologo','/clinical-preview?professional=p');expect(container.textContent).toContain('Acceso restringido');
});
