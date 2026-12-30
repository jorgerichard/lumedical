# Kine Total — backend clínico de laboratorio (v0.1)

Reconstrucción inicial independiente del backend histórico, compatible con el contrato React. **Solo pruebas y datos sintéticos.** No desplegar ni utilizar fichas reales. El almacenamiento relacional SQLite persiste en archivo, permite validar integridad sin instalar un motor externo. Evaluar PostgreSQL/MySQL, migraciones, copias de seguridad y recuperación, HTTPS, secreto gestionado, sesión con cookie HttpOnly/Secure y auditoría de privacidad antes de producción/múltiples profesionales.

## Levantar en laboratorio

Node 24, sin dependencias externas de backend. Ejecutar desde backend:
- Definir `DB_PATH` fuera del repositorio, `ADMIN_FIRST_NAME`, `ADMIN_LAST_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` (mínimo 12 caracteres); `npm run bootstrap` solo una vez.
- Definir `JWT_SECRET` aleatorio de al menos 32 caracteres y `FRONTEND_ORIGIN=http://127.0.0.1:3000`; `npm start` escucha solamente 127.0.0.1:3002.
- Frontend usa `REACT_APP_API_URL` opcional, por defecto `http://127.0.0.1:3002/api`. Ejecutar desde raíz con dependencias instaladas de forma limpia. No reutilizar node_modules versionado.
- `npm test` en backend: DB temporal real, 13 subcasos, reinicio y controles de autorización.

## Modelo
users -> professionals; patients <-> professionals vía assignments; appointments, evolutions, payments referencian la asignación; audit_events registra altas, cambios y operaciones. Sin eliminación física de datos clínicos/financieros, sin roles elegidos por registro público. Un ADMIN puede crear una ficha de profesional y provisionar acceso mediante POST /api/professionals/:id/account; contraseña no se muestra ni se almacena en claro. El profesional ve únicamente pacientes asignados, citas, evoluciones y pagos propios.

Flujos de auth, pacientes, profesionales, asignaciones, citas, evolución y registro de pago ya implementados. Falta UI de provisión/suspensión de cuentas, revocación inmediata de sesiones, validación de superposición por duración de citas, auditoría completa de accesos, políticas de retención, respaldos, GPS, mensajería, tratamientos, categorías, reportes y configuración. No incluye integración de cobros reales. Los módulos pendientes devuelven 501, no resultados simulados. Los avisos de dependencias frontend siguen pendientes.
