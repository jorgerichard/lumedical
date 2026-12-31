# Kine Total · candidato de gestión clínica

La rama candidata es un laboratorio distinto de la versión publicada. Aunque los campos aceptan nombres, RUT con dígito verificador válido y direcciones, usar **únicamente datos sintéticos** en esta etapa. La API exige explícitamente una base de integración llamada `kine_clinical_lab`; el servidor público no habilita el candidato. No hay migración de pacientes de prueba ni cambios a FitTrack.

## Flujo candidato
1. ADMIN registra nombre, RUT, dirección, previsión, diagnóstico, motivo y fármacos; selecciona un profesional activo. Registro y asignación en una sola transacción.
2. ADMIN agenda; restricciones SQL evitan solapamientos del paciente y del profesional. ADMIN coordinador registra los antecedentes iniciales para derivarlos, pero las listas y respuestas de registro/agenda devuelven solo datos operacionales; no devuelven diagnóstico, motivo, fármacos, RUT, previsión ni evolución. La consulta de epicrisis responde 403 al rol ADMIN. Si Jorge también atiende, el laboratorio requiere una cuenta de profesional tratante distinta y la asignación correspondiente; no concede acceso clínico por administrar. Confirmar los perfiles de ingreso clínico y coordinación antes del piloto real.
3. El kinesiólogo accede exclusivamente a sus asignaciones. Agenda de solo lectura; guarda evolución como una nueva versión, sin sobrescribir evidencia anterior.
4. Cierra una epicrisis con instantánea inmutable de la ficha y última versión, fecha y autor. No es firma electrónica ni documento clínico aprobado todavía.
5. La versión clínica publicada permanecerá deshabilitada hasta aprobar los controles de liberación.

## Ensayo automatizado de continuidad (laboratorio)
CI levanta dos servicios PostgreSQL 16 separados. El escenario usa los dos pacientes sintéticos, una cita, dos versiones de evolución y una epicrisis cerrada. La copia lógica se cifra con AES-256-GCM y clave efímera; se simula una segunda copia en el runner, se comprueba el rechazo de clave errónea y ciphertext alterado, y se restaura exclusivamente en el segundo contenedor nuevo. Se comparan contenido y conteos (sin imprimir fichas), auditoría y relaciones. Se revocan sesiones restauradas, se prueba que los profesionales recuperan sus propias fichas con reautenticación y que el informe sellado y las versiones permanecen inmutables. El origen no se conmuta. No es respaldo operativo ni demuestra almacenamiento externo, periodicidad, custodia de claves, retención o recuperación de una región real: esas condiciones siguen pendientes.

## Lista de aceptación antes de tratar datos reales
- [ ] Responsable del tratamiento identificado; aviso de privacidad y base jurídica para atención, derechos y conservación; revisión por profesional competente en normativa chilena.
- [ ] Contrato de encargado de tratamiento y garantías para la región/transferencias internacionales del alojamiento y respaldos.
- [ ] Servicio con continuidad y almacenamiento independiente del Trial; copias cifradas al incorporar documentos, una copia operativa y otra en almacenamiento independiente controlado, claves bajo control del titular responsable; restauración y exportación verificadas y plan de conservación de al menos 15 años desde último registro pertinente.
- [ ] MFA de cada profesional, recuperación segura, baja de cuentas y registro de accesos; privilegios clínicos mínimos (ADMIN no implica derecho indiscriminado a leer antecedentes de salud).
- [ ] Cifrado y claves clínicas separadas según evaluación de riesgo; auditoría de consulta, cambios y exportación; control de acceso y revisión de vulnerabilidades independiente.
- [ ] Procedimiento de incidentes, continuidad, derechos de pacientes y entrega de copia clínica estructurada; aceptación del flujo y verificación clínica por Kine Total.
- [ ] Prueba de carga, restauración, control de acceso y revisión de datos sintéticos; publicar solo tras aprobación explícita del entorno definitivo.

Fuentes de referencia: Ley 20.584, Decreto 41 del Ministerio de Salud, Ley 19.628 modificada por Ley 21.719 y documentación de conservación de Railway. No se declara cumplimiento legal por estas pruebas.
