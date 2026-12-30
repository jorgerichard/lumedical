# Kine Total - revisión integral de seguridad (laboratorio)
Base: feature/kine-total-care-flow (3aab80e9). Alcance: código React, API Node, PostgreSQL,
operaciones HTTPS, restauración y flujo clínico. Datos exclusivamente ficticios.

| Hallazgo | Riesgo | Mitigación en la rama |
|---|---|---|
| Provisión directa heredada | Alto: administrador conoce contraseña del profesional | Deshabilitada por defecto; invitación privada de un uso. Solo fixture explícito en pruebas antiguas. |
| Creación de evolución/pago sin cita por API heredada | Alto: evita controles de autoría/cierre y unicidad por atención | Deshabilitada por defecto. El flujo integrado es la única alta nueva. |
| Revocación entre autenticación y escritura | Alto: TOCTOU de sesión suspendida | Revalidación y bloqueo de usuario dentro de la transacción de escritura. |
| Límite de intentos reiniciable por login válido | Medio: abuso o intentos automatizados | Ventanas por cuenta e IP, éxito no reinicia cuota IP; límite adicional para invitaciones y memoria acotada. |
| Rutas ambiguas y tipo de contenido permisivo | Medio: comportamiento no previsto | Segmentación canónica y encabezado JSON exacto. |
| Importe de pago vinculado pendiente editable | Medio: discrepancia de monto | Identidad, importe, medio y descripción congelados; solo estado. |
| Respaldo y sesión | Control existente | AES-256-GCM, restauración aislada, sesiones revocadas, rol runtime sin DDL. |
| Exposición de datos | Control existente | Autorización por profesional asignado, cookies opacas, HTTPS, CSRF, PDF autenticado y no-store. |

## Riesgos abiertos antes de datos reales
- Repositorio público: no introducir fichas, credenciales o respaldos; acordar visibilidad y accesos.
- Demo local, no dominio público ni certificado público. Infraestructura definitiva, TLS de DB,
  MFA para administradores, gestión centralizada de secretos y sesiones, límites distribuidos
  y alertas por actividad anómala siguen pendientes.
- Política de acceso mínimo a clínica para administradores separados, rectificaciones de registros
  finales, retención, consentimiento, ejercicio de derechos, revisión normativa chilena por responsable
  y prueba de recuperación operacional programada. Sin certificación legal ni clínica.
- Catálogo de prestaciones, facturación tributaria, devoluciones, integraciones externas y GPS no implementados.
- No afirmar seguridad absoluta: análisis de dependencias, pruebas funcionales y revisión de código no sustituyen
  un pentest independiente con alcance autorizado.
