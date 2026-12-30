#!/usr/bin/env bash
set -euo pipefail
umask 077
cd /app
# This entrypoint is for the synthetic demo only. No default passwords, no public DB.
[[ "${DEMO_ADMIN_PASSWORD:-}" =~ ^[a-zA-Z0-9_-]{20,128}$ ]] && [[ "${DEMO_CLINICIAN_PASSWORD:-}" =~ ^[a-zA-Z0-9_-]{20,128}$ ]] && [[ "$DEMO_ADMIN_PASSWORD" != "$DEMO_CLINICIAN_PASSWORD" ]] || { echo 'Set two distinct strong demo passwords'; exit 1; }
[[ "${RAILWAY_PUBLIC_DOMAIN:-}" =~ ^[a-z0-9-]+\.up\.railway\.app$ ]] || { echo 'Configure a Railway HTTPS domain';exit 1; }
data=/data/kine-demo
mkdir -p "$data"
chown root:postgres "$data";chmod 750 "$data"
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
trap cleanup EXIT;trap 'exit 130' INT;trap 'exit 0' TERM # Railway sleep/replacement sends SIGTERM; normal shutdown after cleanup.
owner_pw="$(cat "$data/owner-password")";app_pw="$(cat "$data/app-password")"
export DATABASE_URL="postgresql://kine_admin:$owner_pw@127.0.0.1:5432/kine_lab"
if [[ ! -f "$data/seeded" ]];then
  # Stop if interrupted instead of silently resetting an existing database.
  PGPASSWORD="$owner_pw" psql -h 127.0.0.1 -U kine_admin -d postgres -v ON_ERROR_STOP=1 -c 'CREATE DATABASE kine_lab' >/dev/null
  ADMIN_FIRST_NAME=Admin ADMIN_LAST_NAME=Demostración ADMIN_EMAIL=admin-demo@example.invalid ADMIN_PASSWORD="$DEMO_ADMIN_PASSWORD" node backend/postgres/bootstrap.mjs
  APP_DB_PASSWORD="$app_pw" node backend/postgres/provision-lab-role.mjs
  DATABASE_URL="postgresql://kine_app:$app_pw@127.0.0.1:5432/kine_lab" gosu kineapp node backend/postgres/seed-container.mjs
  touch "$data/seeded"
fi
unset owner_pw ADMIN_PASSWORD DEMO_ADMIN_PASSWORD DEMO_CLINICIAN_PASSWORD APP_DB_PASSWORD
export DATABASE_URL="postgresql://kine_app:$app_pw@127.0.0.1:5432/kine_lab"
unset app_pw
export FRONTEND_BUILD_DIR=/app/build
gosu kineapp node backend/postgres/mobile-server.mjs &
api_pid=$!
wait "$api_pid"
