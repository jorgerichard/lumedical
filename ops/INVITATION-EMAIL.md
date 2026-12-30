# Invitaciones por correo · piloto controlado
El DEMO conserva guardado + invitación en una transacción local. El correo es un paso posterior; si el proveedor falla, la ficha y el enlace privado siguen disponibles. La recepción en el buzón no se deduce de la aceptación HTTP.
## Configuración, solo luego de autorización
- Railway Free/Trial no permite SMTP saliente; se usa la API HTTPS de Resend: https://docs.railway.com/networking/outbound-networking.
- Verificar un subdominio de envío dedicado, **avisos.kine-total.cl**, con los registros DNS que genere Resend. No modificar MX/SPF/DKIM del dominio raíz ni el correo existente. Mantener desactivado el seguimiento de clics/aperturas.
- Usar exclusivamente plan Free y una clave de solo envío restringida al subdominio. No poner claves en GitHub, código, HTML, logs ni frontend.
- En las variables **privadas del servicio Kine Total Demo** (no variables compartidas ni FitTrack), desplegar juntas:
  - KINE_INVITE_EMAIL_MODE=resend-pilot
  - KINE_RESEND_API_KEY=(secreto del proveedor)
  - KINE_INVITE_PILOT_EMAIL=(un único correo real autorizado)
- Sin estas variables o si son inválidas, se conserva envío manual sin hacer llamadas externas. Para desactivar piloto, poner modo manual y retirar el secreto.
- La API acepta únicamente el correo piloto configurado como excepción al dominio ficticio. Siguen siendo obligatorios datos de identidad/paciente ficticios. La cuenta no recibe permisos de ADMIN.
- El correo lleva solo el enlace de activación temporal, no contraseña ni datos clínicos. No se comparte un enlace de activación entre destinatarios. Usar el botón de renovación solo cuando sea necesario: revoca la invitación anterior.
## Pruebas
`node --test backend/postgres/test/invitation-email.test.mjs` intercepta la API HTTP sin enviar mensajes. Las pruebas PostgreSQL verifican que un rechazo conserva el perfil, una renovación invalida el enlace anterior, el correo piloto activa solamente un profesional y no permite datos clínicos reales.
Validar luego con una única invitación al correo piloto autorizado, confirmar su recepción (bandeja normal o spam), activar la cuenta y verificar permisos. No habilitar altas reales generales antes de revisar seguridad y privacidad clínica.
