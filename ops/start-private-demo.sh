#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
umask 077
command -v docker >/dev/null && docker compose version >/dev/null
command -v openssl >/dev/null
command -v node >/dev/null
root="$PWD"
project="kine_demo_$(openssl rand -hex 5)"
# Each run is an isolated lab, never connected to an existing application database.
mkdir -p .demo-private
secret_dir="$(mktemp -d "$root/.demo-private/$project.XXXXXX")"
export DEMO_DB_PASSWORD="$(openssl rand -hex 32)"
export APP_DB_PASSWORD="$(openssl rand -hex 32)"
export ADMIN_PASSWORD="$(openssl rand -hex 24)"
export DEMO_ADMIN_PASSWORD="$ADMIN_PASSWORD"
export DEMO_CLINICIAN_PASSWORD="$(openssl rand -hex 24)"
export ADMIN_FIRST_NAME=Admin ADMIN_LAST_NAME=Demostración ADMIN_EMAIL=admin-demo@example.invalid
export DATABASE_URL="postgresql://kine_admin:$DEMO_DB_PASSWORD@127.0.0.1:55432/kine_lab"
export TLS_CERT_FILE="$secret_dir/server.crt" TLS_KEY_FILE="$secret_dir/server.key"
export NODE_EXTRA_CA_CERTS="$TLS_CERT_FILE" FRONTEND_BUILD_DIR="$root/build"
printf 'Admin: admin-demo@example.invalid\nContraseña: %s\nKinesiólogo: kine-demo@example.invalid\nContraseña: %s\n' "$DEMO_ADMIN_PASSWORD" "$DEMO_CLINICIAN_PASSWORD" > "$secret_dir/credentials.txt"
docker_cmd=(docker compose -p "$project" -f ops/private-demo.compose.yml)
cleanup(){ if [[ -n "${server_pid:-}" ]];then kill "$server_pid" 2>/dev/null||true;wait "$server_pid" 2>/dev/null||true;fi; "${docker_cmd[@]}" stop >/dev/null 2>&1||true; }
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
npm ci --ignore-scripts --no-audit --no-fund
VITE_API_URL=/api npm run build
(cd backend/postgres && npm ci --ignore-scripts --no-audit --no-fund)
"${docker_cmd[@]}" up -d --wait
node backend/postgres/bootstrap.mjs
node backend/postgres/provision-lab-role.mjs
openssl req -x509 -newkey rsa:2048 -sha256 -nodes -days 1 -subj '/CN=127.0.0.1' -addext 'subjectAltName=IP:127.0.0.1' -keyout "$TLS_KEY_FILE" -out "$TLS_CERT_FILE" >/dev/null 2>&1
DATABASE_URL="postgresql://kine_app:$APP_DB_PASSWORD@127.0.0.1:55432/kine_lab" node backend/postgres/https-server.mjs > "$secret_dir/server.log" 2>&1 &
server_pid=$!
for n in $(seq 1 30); do curl -fsS --cacert "$TLS_CERT_FILE" https://127.0.0.1:8443/api/health >/dev/null 2>&1 && break; sleep 1; done
curl -fsS --cacert "$TLS_CERT_FILE" https://127.0.0.1:8443/api/health >/dev/null
node qa/seed_private_demo.mjs
node qa/verify_private_demo.mjs
echo "DEMO privada: https://127.0.0.1:8443/login"
echo "Credenciales locales (no publicar): $secret_dir/credentials.txt"
echo "Certificado autofirmado de laboratorio: $TLS_CERT_FILE"
echo "El acceso es loopback; detener con Ctrl+C. Los volúmenes se conservan."
if [[ "${DEMO_CHECK_ONLY:-0}" != 1 ]]; then wait "$server_pid"; fi
