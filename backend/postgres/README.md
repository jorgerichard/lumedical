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
