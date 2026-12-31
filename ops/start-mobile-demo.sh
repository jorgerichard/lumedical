#!/usr/bin/env bash
set -euo pipefail
umask 077
cd /app
# Distinct runtime modes, directories and databases. Never promote demo records.
onboarding=0; db_name=kine_lab; data=/data/kine-demo
if [[ "${KINE_ONBOARDING:-0}" == 1 ]];then
  [[ "${KINE_IMAGE_MODE:-}" == onboarding && "${KINE_ADMIN_EMAIL:-}" == *@* && "${KINE_ADMIN_EMAIL:-}" != *.invalid && "${KINE_INVITE_EMAIL_MODE:-}" == resend-professional && -n "${KINE_RESEND_API_KEY:-}" ]] || { echo 'Production onboarding prerequisites missing'; exit 1; }
  mountpoint -q /data || { echo "Persistent onboarding volume required"; exit 1; }
  onboarding=1; db_name=kine_onboarding; data=/data/kine-onboarding
  if [[ "${KINE_ADMIN_SETUP_MODE:-}" == email ]];then
    [[ "${KINE_ADMIN_EMAIL:-}" != *@example.com ]] || { echo 'Fixture email prohibited in real setup'; exit 1; }
  else
    [[ "${KINE_ADMIN_EMAIL:-}" == *@example.com && "${KINE_ADMIN_TOTP_SECRET:-}" =~ ^[A-Z2-7]{32,64}$ && ( -f "$data/seeded" || "${KINE_ADMIN_PASSWORD:-}" =~ ^[a-zA-Z0-9_-]{24,128}$ ) ]] || { echo 'Direct password initialization is fixture-only'; exit 1; }
  fi
else
[[ "${KINE_IMAGE_MODE:-demo}" == demo ]] || { echo "Build/runtime mode mismatch"; exit 1; }
[[ "${DEMO_ADMIN_PASSWORD:-}" =~ ^[a-zA-Z0-9_-]{20,128}$ ]] && [[ "${DEMO_CLINICIAN_PASSWORD:-}" =~ ^[a-zA-Z0-9_-]{20,128}$ ]] && [[ "$DEMO_ADMIN_PASSWORD" != "$DEMO_CLINICIAN_PASSWORD" ]] || { echo 'Set two distinct strong demo passwords'; exit 1; }
fi
[[ "${RAILWAY_PUBLIC_DOMAIN:-}" =~ ^[a-z0-9-]+\.up\.railway\.app$ ]] || { echo 'Configure a Railway HTTPS domain';exit 1; }
mkdir -p "$data"
chown root:postgres "$data";chmod 750 "$data"
if [[ "$onboarding" == 1 && "${KINE_ADMIN_SETUP_MODE:-}" == email ]];then
  if [[ ! -f "$data/admin-totp" ]];then
    [[ ! -f "$data/seeded" ]] || { echo 'Missing administrator authenticator recovery secret; no unsafe reset'; exit 1; }
    node --input-type=module -e "import {makeTotpSecret} from './backend/postgres/admin-setup.mjs'; process.stdout.write(makeTotpSecret())" > "$data/admin-totp"
    chmod 600 "$data/admin-totp"
  fi
  export KINE_ADMIN_TOTP_SECRET="$(cat "$data/admin-totp")"
  [[ "$KINE_ADMIN_TOTP_SECRET" =~ ^[A-Z2-7]{32,64}$ ]] || exit 1
fi
export PGDATA="$data/pgdata"
if [[ ! -f "$PGDATA/PG_VERSION" ]];then
  mkdir -p "$PGDATA";chown postgres:postgres "$PGDATA";chmod 700 "$PGDATA"
  node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('hex'))" > "$data/owner-password"
  node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('hex'))" > "$data/app-password"
  cp "$data/owner-password" /tmp/kine-pg-init-password;chown postgres:postgres /tmp/kine-pg-init-password;chmod 600 /tmp/kine-pg-init-password
  gosu postgres initdb -D "$PGDATA" -U kine_admin --pwfile=/tmp/kine-pg-init-password --auth-host=scram-sha-256 --auth-local=scram-sha-256 --encoding=UTF8 --no-locale >/dev/null
  rm -f /tmp/kine-pg-init-password
fi
[[ -f "$data/owner-password" && -f "$data/app-password" ]] || { echo 'Missing private database credentials; refusing unsafe reset';exit 1; }
gosu postgres pg_ctl -D "$PGDATA" -l "$PGDATA/server.log" -o "-h 127.0.0.1 -p 5432 -k /tmp -c shared_buffers=32MB -c max_connections=20 -c log_statement=none" -w start >/dev/null
cleanup(){ if [[ -n "${api_pid:-}" ]];then kill "$api_pid" 2>/dev/null||true; wait "$api_pid" 2>/dev/null||true;fi; gosu postgres pg_ctl -D "$PGDATA" -m fast stop >/dev/null 2>&1||true; }
trap cleanup EXIT;trap 'exit 0' INT TERM # Intended orchestrator stop returns success after cleanup.
owner_pw="$(cat "$data/owner-password")";app_pw="$(cat "$data/app-password")"
export DATABASE_URL="postgresql://kine_admin:$owner_pw@127.0.0.1:5432/$db_name"
if [[ ! -f "$data/seeded" ]];then
  # Stop if interrupted instead of silently resetting an existing database.
  PGPASSWORD="$owner_pw" psql -h 127.0.0.1 -U kine_admin -d postgres -v ON_ERROR_STOP=1 -c "CREATE DATABASE $db_name" >/dev/null
  if [[ "$onboarding" == 1 ]];then
    if [[ "${KINE_ADMIN_SETUP_MODE:-}" != email ]];then
      ADMIN_FIRST_NAME=Admin ADMIN_LAST_NAME=Kine\ Total ADMIN_EMAIL="$KINE_ADMIN_EMAIL" ADMIN_PASSWORD="$KINE_ADMIN_PASSWORD" node backend/postgres/bootstrap.mjs
    fi
    KINE_ONBOARDING=1 APP_DB_PASSWORD="$app_pw" node backend/postgres/provision-lab-role.mjs
  else
  ADMIN_FIRST_NAME=Admin ADMIN_LAST_NAME=Demostración ADMIN_EMAIL=admin-demo@example.invalid ADMIN_PASSWORD="$DEMO_ADMIN_PASSWORD" node backend/postgres/bootstrap.mjs
  APP_DB_PASSWORD="$app_pw" node backend/postgres/provision-lab-role.mjs
  DATABASE_URL="postgresql://kine_app:$app_pw@127.0.0.1:5432/$db_name" gosu kineapp node backend/postgres/seed-container.mjs
  fi
  touch "$data/seeded"
fi
# Forward-only, idempotent migration. Run on both fresh and existing onboarding volumes.
if [[ "$onboarding" == 1 ]];then
  PGPASSWORD="$owner_pw" psql -h 127.0.0.1 -U kine_admin -d kine_onboarding -v ON_ERROR_STOP=1 -f /app/backend/postgres/practice-schema.sql >/dev/null
  PGPASSWORD="$owner_pw" psql -h 127.0.0.1 -U kine_admin -d kine_onboarding -v ON_ERROR_STOP=1 -c "GRANT SELECT,INSERT,UPDATE ON practice_cases TO kine_app; REVOKE DELETE ON practice_cases FROM kine_app" >/dev/null
fi
unset owner_pw ADMIN_PASSWORD DEMO_ADMIN_PASSWORD DEMO_CLINICIAN_PASSWORD APP_DB_PASSWORD KINE_ADMIN_PASSWORD
export DATABASE_URL="postgresql://kine_app:$app_pw@127.0.0.1:5432/$db_name"
unset app_pw
export FRONTEND_BUILD_DIR=/app/build
gosu kineapp node backend/postgres/mobile-server.mjs &
api_pid=$!
wait "$api_pid"
