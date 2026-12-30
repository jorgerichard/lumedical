# Kine Total clínica — PostgreSQL de laboratorio (v0.2)

Evolución del backend SQLite aprobado. Esta rama prepara un **nuevo esquema PostgreSQL 16**, API Node 24 + driver pg, sesiones opacas persistentes y permisos verificados por servidor. No se copiaron datos ni se migraron registros reales. No es un servicio clínico desplegado. Los scripts de la versión SQLite permanecen como referencia en la rama anterior; esta rama utiliza `backend/postgres`.

## Uso local (solo laboratorio)
1. Configurar una contraseña única de laboratorio y ejecutar `docker compose -f backend/postgres/compose.yml up -d` si se dispone de Docker. PostgreSQL solo publicado en loopback.
2. En `backend/postgres`: `npm ci --ignore-scripts`. Definir `DATABASE_URL`, `ADMIN_FIRST_NAME`, `ADMIN_LAST_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` (mínimo 12 caracteres); `npm run bootstrap` una sola vez en BD aislada.
3. Definir `FRONTEND_ORIGIN=http://127.0.0.1:3000` y `LAB_INSECURE_COOKIE=1` exclusivamente en ese laboratorio HTTP de loopback; `npm start`. La opción por defecto usa cookie Secure. API CPU local, no publicar a Internet.
4. El frontend usa React, `VITE_API_URL` opcional por defecto `http://127.0.0.1:3002/api`. En producción se requeriría HTTPS con un origen seguro, proxy aprobado, TLS de base de datos y secretos gestionados. No usar sesión demo con pacientes.
5. Pruebas API: `TEST_DATABASE_URL` debe apuntar a PostgreSQL desechable de nombre `kine_lab` vacía; `npm test`. No se borra una BD con datos. GitHub Actions levanta tres servicios independientes para API, UI y carga local.

## Controles de esta fase
- Hash de contraseña scrypt con sal; sesiones aleatorias, hash SHA-256 en BD, expiración 1 h, cookie HttpOnly, SameSite=Strict, Secure por defecto. El token no se entrega por JSON ni se almacena en localStorage. Logout revoca en servidor; suspensión de profesional revoca todas sus sesiones y nueva autenticación requiere cuenta activada.
- Validación Origin + cabecera X-Kine-Request para mutaciones, CORS exacto, JSON con tamaño límite, rate limit de login en proceso (no distribuido).
- PostgreSQL con FK, índices, RUT único y horario único; pagos CLP enteros y estados terminales. Transacciones y bloqueo de filas para actualización terminal concurrente y archivo/cita. Trazabilidad de altas, cambios y lecturas clínicas clave.
- Pruebas E2E React y JMeter con datos ficticios (20 pacientes; consulta autenticada con auditoría, no pagos reales ni carga de escritura clínica).

## Pendientes antes de uso real
Auditoría formal de amenazas y privacidad, HTTPS/DB TLS, backup cifrado y restauración independiente, revocación ante cambio de contraseña/MFA, rate limiting distribuido, política de retención y acceso a fichas, separación de entornos y autorización operativa; migración de datos mediante proceso revisado con respaldo; duraciones y superposición completa de citas; interfaz de administración de cuentas; módulos secundarios. Herramientas frontend migradas de CRA a Vite/Vitest y dependencias directas actualizadas; ejecutar npm audit y pruebas completas. No se autoriza producción.

### Gestión clínica (migración 2)

La rama de laboratorio agrega invitaciones de 24 horas con token aleatorio de
256 bits, almacenado únicamente como SHA-256. El administrador genera o renueva
un enlace privado (fragmento de URL, no enviado por el sistema), y el profesional
elige su propia contraseña. Renovar o editar una ficha invalida el enlace anterior;
aceptar vincula la cuenta al rol y correo previamente definidos y consume el token.
La suspensión revoca sesiones y la reactivación exige un nuevo inicio de sesión.
El endpoint histórico de provisión directa se conserva para fixtures de laboratorio;
no es parte de la interfaz de incorporación.

El kinesiólogo asignado redacta, edita y finaliza informes de evaluación, evolución
y alta. El administrador puede consultarlos, pero no alterar su autoría clínica.
El cierre es transaccional y la base impide modificar informes finalizados; no se
eliminan registros clínicos. Las fechas, autor, asignación y lecturas se auditan
sin incluir contenido clínico en el log. La restauración incluye informes.
La migración se ejecuta con el propietario durante mantenimiento; el runtime
requiere ambas versiones del esquema y necesita las nuevas concesiones de informes.
No representa certificación clínica ni autorización para usar datos reales.

### Agenda y exportación (migración 3)

Agenda de día y semana (lunes a domingo, horario civil de Chile); duración
15 a 180 minutos, reprogramación, cancelación y cierre no destructivo.
PostgreSQL 16 usa restricciones de exclusión GiST (extensión btree_gist) para
evitar solapamientos de paciente o profesional incluso en concurrencia.
La migración asigna 60 minutos a las citas históricas del laboratorio; si
hay solapamientos se detiene sin borrar datos. Antes de migrar datos reales
se debe inventariar duración histórica y resolver conflictos con el equipo.
El usuario de ejecución no crea extensiones ni tablas.

Solo informes finalizados se exportan por HTTP autenticado, no se publican
archivos ni se envían a destinatarios. La autoría y el nombre del paciente
se congelan al finalizar; registros antiguos se completan con los datos
vigentes en el momento de migración. El PDF se genera en memoria con PDFKit
y fuente DejaVu, conserva texto castellano, pagina contenido y registra la
descarga en auditoría. Los caracteres sin glifo se representan de forma
explícita por su código Unicode. No contiene firma electrónica avanzada.
Los módulos de GPS geolocalización y otros módulos pendientes no se
simulan como funcionalidades operativas.

### Flujo integrado (migración 4)

Las citas agendadas se completan desde su ficha: el profesional asignado
consigna evolución, tratamiento realizado y seguimiento en un registro final,
en la misma transacción que cierra la cita. Citas canceladas no admiten
registros; las completadas históricas sin ficha pueden documentarse después
por su autor asignado. Un reintento idéntico devuelve el mismo registro;
uno diferente se rechaza. FK compuesta preserva paciente/profesional y una
restricción única previene duplicados. La migración no inventa vínculos de
evoluciones ni pagos anteriores.

El administrador registra un pago pendiente solo después de la documentación
clínica y el cierre; luego confirma manualmente la recepción o cancela el
registro. El monto es entero CLP, no hay pasarela de pago, cargo, boleta
tributaria ni conciliación bancaria. Un solo registro por atención; pagos
parciales, devoluciones y rectificaciones clínicas son mejoras pendientes.
Los listados de evolución, tratamientos y pagos muestran los registros
integrados e históricos sin inferir vínculos. La API previa para registros
sin vínculo sigue disponible por compatibilidad de laboratorio; la interfaz
dirige las nuevas operaciones por la ficha integrada. Sin datos reales.

### Demo privada y revisión de seguridad
Ver [revisión](../../ops/SECURITY-REVIEW.md). En el runtime estricto la provisión
directa de cuenta y altas sin cita (evolución, pago) están bloqueadas; las pruebas
históricas habilitan fixtures explícitos únicamente al instanciar el servidor.
La transacción de escritura revalida la sesión y serializa con suspensión.
Los límites de intentos son locales al proceso, no una solución distribuida.
La demo usa PostgreSQL independiente, loopback HTTPS y datos exclusivamente ficticios.
`qa/seed_private_demo.mjs` requiere entorno demo con admin ficticio
admin-demo@example.invalid, variables DEMO_ADMIN_PASSWORD y DEMO_CLINICIAN_PASSWORD
generadas localmente, y el certificado de laboratorio explícitamente confiado.
No copiar secretos al repositorio ni publicar la demo.

Para levantar una demostración reproducible desde Linux/WSL con Docker Compose,
Node 24 y OpenSSL: `bash ops/start-private-demo.sh` desde el repositorio.
Crea un proyecto Docker distinto, PostgreSQL solo en 127.0.0.1:55432,
credenciales aleatorias ignoradas por Git, certificado local HTTPS y dos
pacientes ficticios. La consola indica dónde consultar las credenciales.
No existe acceso desde el teléfono ni otros equipos; no abrir puertos ni
publicar el certificado. La tarea de CI usa `DEMO_CHECK_ONLY=1`: verifica
la API y el PDF y detiene los procesos; no deja un servidor público.

### Demo móvil (Railway, exclusivamente laboratorio)
La rama móvil incluye un Dockerfile con Node 24 y PostgreSQL 16 en un único
servicio. Solo se expone el puerto HTTP de aplicación a la terminación TLS de
Railway; PostgreSQL escucha exclusivamente en loopback. Requiere dos contraseñas
aleatorias distintas en DEMO_ADMIN_PASSWORD y DEMO_CLINICIAN_PASSWORD, dominio
Railway generado y volumen privado montado en /data para conservar la demo tras
reinicios. No se usa ninguna base anterior ni se permite el alta de identidades
que no cumplan el formato sintético (RUT 99…, teléfono 000000000, correo example.invalid).
El banner avisa que es una demostración y no realiza cobros. La aplicación
rechaza host, protocolo y origen incorrectos; el runtime usa un rol SQL
sin DDL. El límite de intentos vive en el proceso y no sustituye MFA o WAF.
El despliegue no está autorizado para pacientes reales; no activar pagos
ni plan con costo.
