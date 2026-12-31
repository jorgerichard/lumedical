# Incorporación profesional aislada (candidato; no desplegado)

La nueva imagen permite invitar kinesiólogos con datos de contacto reales, sin ampliar
los permisos del DEMO ni habilitar información de pacientes. La cuenta ADMIN requiere
contraseña propia y código TOTP de un autenticador. Se bloquea reutilización del código
en PostgreSQL. La cuenta profesional solo consulta su ficha y no tiene permisos ADMIN.

## Preparar infraestructura separada
- Conservar la rama/demo actual. No copiar sus usuarios, contraseña, registros, volumen ni secretos.
- Confirmar que el alojamiento puede operar sin costes inesperados y con almacenamiento persistente
  adecuado. No introducir datos personales en repositorio, logs ni servicios de prueba.
- Confirmar con el responsable de Kine Total el aviso de privacidad, base de tratamiento,
  período de conservación, borrado/corrección y canal para solicitudes de los profesionales.
- Crear servicio HTTPS separado con volumen privado en /data; construir con
  Docker build arg KINE_IMAGE_MODE=onboarding, iniciar con KINE_ONBOARDING=1,
  KINE_INVITE_EMAIL_MODE=resend-professional, dominio HTTPS asignado, clave Resend de solo envío
  limitada al subdominio avisos.kine-total.cl y correo ADMIN autorizado.
  Configurar KINE_ADMIN_SETUP_MODE=email y KINE_ADMIN_SETUP_GENERATION=initial. Enviar una sola
  invitación administrativa autorizada; la aplicación crea 160 bits aleatorios de secreto TOTP
  en un archivo privado del nuevo volumen, un token de activación hasheado en BD y un enlace
  válido 24h al correo. El usuario define su contraseña (16+ caracteres) y configura su
  autenticador en HTTPS; solo quien dispone del enlace puede ver la clave de incorporación.
  No usar secretos de demo, publicar códigos ni abrir el enlace de activación del dueño.
- Rearranques no reenvían el mensaje. Si falla o vence y todavía no hay ADMIN, una nueva generación
  requiere aprobación de un reenvío; no reactivar tokens antiguos. Una vez activo, el código de
  configuración no se mostrará nuevamente. El usuario conserva una copia privada de la clave TOTP
  en su gestor de contraseñas; la recuperación debe ensayarse sin usar datos reales.
- Nueva ruta /data/kine-onboarding y DB kine_onboarding. El runtime solo tiene permisos a users,
  sessions, professionals, vista agregada de límite de invitaciones e inserción de auditoría;
  NO puede acceder a tablas de pacientes, agenda, evolución, pagos o informes.
- Límite 5 invitaciones por hora y 20 por 24h (además de cuota de proveedor); no reintentos automáticos.
  El administrador confirma que el destinatario espera la invitación. Token de un solo uso, 24 h,
  hash en BD y enviado exclusivamente al correo; nunca mostrarlo en ADMIN en esta modalidad.
  El estado aceptado significa aceptación del proveedor, no recepción confirmada.
- Verificar acceso de ADMIN con MFA, recepción/activación en correo propio autorizado, suspensión,
  ausencia de datos demo, aislamiento de dos profesionales, denegación clínica y recuperación
  cifrada. No enviar mensajes a terceros durante QA.

## Puerta clínica aún cerrada
El nuevo servicio es una fase de incorporación, no está habilitado para datos de salud.
Antes de permitir pacientes, pagos o informes: confirmar responsable y obligaciones aplicables,
permisos clínicos de mínimo privilegio, MFA y recuperación, cifrado y ciclo de vida de respaldos
fuera del host, restauración real en entorno separado, acceso y auditoría, política de privacidad
y retención, pruebas independientes de seguridad y disponibilidad. No basta con quitar un banner.

## Respaldo profesional
Railway Trial/Free puede no ofrecer creación de snapshots; no contratar Pro sin autorización.
El contenedor incorpora un operador dedicado: /app/ops/onboarding-recovery.sh backup <archivo.enc>.
Usa pg_dump consistente y cifrado AES-256-GCM autenticado, clave independiente de 256 bits.
Copiar el ciphertext a almacenamiento privado autorizado fuera del servicio y conservar la clave
por separado en custodia del propietario. La clave TOTP del propietario se custodia por separado
(por ejemplo en su gestor de contraseñas); no se exporta en el dump. La restauración debe ejecutarse
solo en laboratorio aislado y base nueva kine_restore_* (requiere KINE_RESTORE_LAB=1), nunca sobre
producción: autentica antes de restaurar y revoca la totalidad de sesiones e invitaciones pendientes.

## Práctica persistente por cuenta
ADMIN asigna hasta cinco casos predefinidos a cada profesional activo; ambos acceden desde «Mi aplicación (prueba)» y los módulos de agenda, pacientes, evolución, informes y pagos. Se guardan exclusivamente número de caso, fecha/hora, etapa y vínculo al usuario en la tabla practice_cases. No se admiten nombres, RUT, texto libre, expedientes reales ni cobros. ADMIN elige el profesional a cargo, asigna pacientes, agenda y confirma pagos ficticios; no suplanta su sesión. Profesionales solo consultan su propia agenda y pacientes asignados y registran atención, informe y pago ficticio. La migración 8 amplía la tabla independiente para registrar pacientes asignados sin cita y conserva filas previas, de forma idempotente, sin cambiar usuarios, claves, roles clínicos ni expedientes. Los respaldos cifrados incluyen esta tabla. La puerta clínica real sigue cerrada.

## Ficha de ingreso y evolución ficticias (migración 9)
Se conserva la separación por usuario. La agenda ADMIN solicita nombre de prueba numérico, dirección ficticia, RUT no real reservado, previsión, diagnóstico, motivo y fármacos. El profesional puede consultar la ficha y guardar o editar evolución de prueba antes de cerrar el informe. El cierre bloquea cambios posteriores, la revisión evita sobrescrituras y la epicrisis resume la ficha y la evolución sin firma. La confirmación de datos ficticios es obligatoria para escribir; filtros básicos de identificadores no garantizan anonimización. No se ingresan datos de pacientes reales. No se amplían permisos sobre expedientes clínicos reales.
