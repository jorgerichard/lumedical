import React,{act} from 'react';
import {beforeEach,afterEach,test,expect,vi} from 'vitest';
import {createRoot} from 'react-dom/client';
import {MemoryRouter} from 'react-router-dom';
import ClinicalPreview from './ClinicalPreview';
import {useAuth} from '../context/AuthContext';
import {getPractice,updatePractice,getProfessionals} from '../services/api';
vi.mock('../context/AuthContext',()=>({useAuth:vi.fn()}));
vi.mock('../services/api',()=>({getPractice:vi.fn(),updatePractice:vi.fn(),getProfessionals:vi.fn()}));
let root,container,account,db;
const pro={id:'p',userId:'b',firstName:'Profesional',lastName:'Prueba',accountStatus:'active'};
const row=(case_no,stage)=>({case_no,stage,appointment_date:stage?'2027-01-03':null,appointment_hour:stage?10:null,revision:0,intake:null,evolution_note:null});
beforeEach(()=>{global.IS_REACT_ACT_ENVIRONMENT=true;container=document.createElement('div');document.body.append(container);root=createRoot(container);db={};getProfessionals.mockResolvedValue({data:[pro]});getPractice.mockImplementation(async p=>({data:{cases:db[p?'b':account]||[],professional:p?pro:null}}));updatePractice.mockImplementation(async(p,b)=>{const key=p?'b':account;const rows=db[key]||[],prior=rows.find(r=>r.case_no===b.caseNo),stage={assign:0,book:1,care:2,'edit-care':2,report:3,payment:4,confirm:5,intake:prior?.stage}[b.action];db[key]=[...rows.filter(r=>r.case_no!==b.caseNo),{...row(b.caseNo,stage),revision:(prior?.revision??-1)+1,intake:b.intake??prior?.intake??null,evolution_note:b.evolutionNote??prior?.evolution_note??null}];return {data:{cases:db[key],professional:p?pro:null}}})});
afterEach(()=>{act(()=>root.unmount());container.remove();vi.clearAllMocks()});
async function render(id,role,path='/clinical-preview'){account=id;useAuth.mockReturnValue({user:{id,role}});await act(async()=>root.render(<MemoryRouter initialEntries={[path]} key={id+path}><ClinicalPreview/></MemoryRouter>))}
async function click(label){const b=[...container.querySelectorAll('button')].find(x=>x.textContent===label);expect(b).toBeTruthy();await act(async()=>b.click())}
async function confirm(){const el=container.querySelector('input[aria-label="Confirmo datos ficticios"]');expect(el).toBeTruthy();await act(async()=>el.click())}
async function fillNote(value){const el=container.querySelector('textarea[aria-label="Evolución de prueba"]');expect(el).toBeTruthy();await act(async()=>{Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype,'value').set.call(el,value);el.dispatchEvent(new Event('input',{bubbles:true}))})}
async function select(label,value){const el=container.querySelector('select[aria-label="'+label+'"]');expect(el).toBeTruthy();await act(async()=>{el.value=value;el.dispatchEvent(new Event('change',{bubbles:true}))})}
test('ADMIN asigna paciente al profesional elegido y agenda posteriormente',async()=>{
 await render('a','admin','/clinical-preview?module=pacientes');expect(container.textContent).toContain('Selecciona un profesional a cargo');
 await select('Profesional a cargo','p');await click('Asignar paciente de prueba');expect(container.textContent).toContain('asignado correctamente');
 expect(updatePractice).toHaveBeenCalledWith('p',{caseNo:1,action:'assign'});expect(container.textContent).toContain('Responsable: Profesional Prueba');
 await click('Agendar ahora');expect(container.textContent).toContain('Ficha de ingreso');await confirm();await click('Agendar cita de prueba');expect(updatePractice).toHaveBeenLastCalledWith('p',expect.objectContaining({caseNo:1,action:'book'}));expect(container.textContent).toContain('Estado del caso: Pendiente');
 await render('b','kinesiologo');expect(container.textContent).toContain('Agenda de solo lectura');expect(container.textContent).toContain('Estado del caso: Pendiente');expect(container.textContent).not.toContain('Agendar cita de prueba');
});
test('profesional solo ve pacientes asignados, sin agendar o asignar',async()=>{
 db.b=[row(1,0)];await render('b','kinesiologo');expect(container.textContent).toContain('Agenda de solo lectura');expect(container.textContent).not.toContain('Agendar cita de prueba');expect(container.querySelector('input[type=date]')).toBeNull();
 await click('Pacientes');expect(container.textContent).toContain('Paciente de prueba 001');expect(container.textContent).not.toContain('Paciente de prueba 002');expect(container.textContent).not.toContain('Asignar paciente de prueba');expect(updatePractice).not.toHaveBeenCalled();
});
test('profesional documenta atención asignada y ADMIN confirma su pago',async()=>{
 db.b=[row(1,1)];await render('b','kinesiologo');await click('Ir a evolución');await fillNote('Evolución ficticia inicial');await confirm();await click('Registrar atención de prueba');await fillNote('Evolución ficticia revisada');await confirm();await click('Guardar cambios de evolución');await click('Ir a informes');expect(container.textContent).toContain('Evolución ficticia revisada');await click('Cerrar informe de prueba');await click('Ir a pagos');await click('Registrar pago de prueba');expect(container.textContent).toContain('Pago pendiente de confirmación ADMIN');expect(container.textContent).not.toContain('Confirmar pago de prueba');
 await render('a','admin','/clinical-preview?professional=p&module=pagos');await click('Confirmar pago de prueba');expect(updatePractice).toHaveBeenLastCalledWith('p',{caseNo:1,action:'confirm'});expect(container.textContent).toContain('Pago de prueba confirmado');
});
test('aislamiento entre cuentas y sin texto libre fuera del caso',async()=>{
 db.b=[row(1,0)];await render('c','kinesiologo');expect(container.textContent).toContain('Aún no tienes pacientes asignados');expect(container.textContent).not.toContain('Paciente de prueba 001');await render('b','kinesiologo','/clinical-preview?professional=p');expect(container.textContent).toContain('Acceso restringido');expect(container.querySelector('textarea,input[type=text]')).toBeNull();
});
test('invitaciones pendientes visibles pero no se pueden asignar pacientes',async()=>{
 getProfessionals.mockResolvedValue({data:[{id:'pending',userId:null,firstName:'Pendiente',lastName:'Prueba',accountStatus:'invited'}]});
 await render('a','admin','/clinical-preview?module=pacientes');
 expect(container.textContent).toContain('No hay profesionales activos');
 const option=container.querySelector('option[value=pending]');expect(option.disabled).toBe(true);
 expect(container.textContent).not.toContain('Asignar paciente de prueba');
});
