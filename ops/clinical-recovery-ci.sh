#!/usr/bin/env bash
set -euo pipefail
umask 077
# Only CI's two disposable, independently initialized PostgreSQL services.
[[ "$GITHUB_ACTIONS" == true && "$KT_CLINICAL_RECOVERY_LAB" == 1 ]] || { echo 'Synthetic CI only'; exit 2; }
src="$KT_CLINICAL_SOURCE_CONTAINER"
dst="$KT_CLINICAL_RECOVERY_CONTAINER"
[[ "$src" =~ ^[a-f0-9]{64}$ && "$dst" =~ ^[a-f0-9]{64}$ && "$src" != "$dst" ]] || exit 2
db=kine_clinical_lab
sql(){ docker exec "$1" psql -U kine_fixture -d "$2" -Atq -v ON_ERROR_STOP=1 -c "$3"; }
[[ "$(sql "$src" "$db" "SELECT count(*) FROM users WHERE email IN ('fixture0@example.com','fixture1@example.com','fixture2@example.com')")" == 3 ]]
[[ "$(sql "$src" "$db" 'SELECT count(*) FROM users')" == 3 ]]
[[ "$(sql "$src" "$db" "SELECT count(*) FROM clinical_candidate.patients WHERE name LIKE 'Caso sintético %'")" == 2 ]]
[[ "$(sql "$src" "$db" 'SELECT count(*) FROM clinical_candidate.patients')" == 2 ]]
[[ "$(sql "$dst" kine_recovery_seed "SELECT count(*) FROM pg_database WHERE datname='kine_clinical_lab'")" == 0 ]]
root="$(cd "$(dirname "$0")/.." && pwd)"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
mkdir "$tmp/copy"
export BACKUP_KEY="$(node -p "require('node:crypto').randomBytes(32).toString('hex')")"
docker exec "$src" pg_dump -U kine_fixture -d "$db" -Fc --no-owner --no-privileges | node "$root/ops/backup-crypto.mjs" encrypt - "$tmp/clinical.enc"
cp -- "$tmp/clinical.enc" "$tmp/copy/clinical.enc"
cmp -- "$tmp/clinical.enc" "$tmp/copy/clinical.enc"
test "$(stat -c '%a' "$tmp/copy/clinical.enc")" = 600
# Negative controls: corrupt ciphertext and wrong key must not publish plaintext.
cp -- "$tmp/copy/clinical.enc" "$tmp/corrupt.enc"
node -e 'const fs=require("node:fs");const p=process.argv[1];const b=fs.readFileSync(p);b[100]^=1;fs.writeFileSync(p,b)' "$tmp/corrupt.enc"
if node "$root/ops/backup-crypto.mjs" decrypt "$tmp/corrupt.enc" "$tmp/corrupt.dump"; then exit 1; fi
[[ ! -e "$tmp/corrupt.dump" ]]
wrong_key="$(node -p "require('node:crypto').randomBytes(32).toString('hex')")"
if BACKUP_KEY="$wrong_key" node "$root/ops/backup-crypto.mjs" decrypt "$tmp/copy/clinical.enc" "$tmp/wrong.dump"; then exit 1; fi
[[ ! -e "$tmp/wrong.dump" ]]
[[ "$(sql "$dst" kine_recovery_seed "SELECT count(*) FROM pg_database WHERE datname='kine_clinical_lab'")" == 0 ]]
# Restore from the verified second encrypted copy, never write to the source.
node "$root/ops/backup-crypto.mjs" decrypt "$tmp/copy/clinical.enc" "$tmp/verified.dump"
docker exec "$dst" createdb -U kine_fixture -T template0 "$db"
docker exec -i "$dst" pg_restore -U kine_fixture -d "$db" --exit-on-error --single-transaction --no-owner --no-privileges < "$tmp/verified.dump"
rm -f "$tmp/verified.dump"
for table in clinical_candidate.patients clinical_candidate.appointments clinical_candidate.evolution_versions clinical_candidate.epicrises public.users public.professionals public.audit_events public.schema_versions; do
 query="SELECT count(*) || ':' || md5(COALESCE(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text)::text,'')) FROM $table t"
 [[ "$(sql "$src" "$db" "$query")" == "$(sql "$dst" "$db" "$query")" ]] || { echo "Content mismatch: $table"; exit 1; }
 echo "Restored count/content match: $table"
done
# Invalidate recovered credentials before any API starts. Source sessions remain active.
query="SELECT count(*) || ':' || md5(COALESCE(jsonb_agg(to_jsonb(t)-'revokedat' ORDER BY tokenhash)::text,'')) FROM sessions t"
[[ "$(sql "$src" "$db" "$query")" == "$(sql "$dst" "$db" "$query")" ]]
sql "$dst" "$db" 'UPDATE sessions SET revokedat=now() WHERE revokedat IS NULL' >/dev/null
[[ "$(sql "$src" "$db" "$query")" == "$(sql "$dst" "$db" "$query")" ]]
[[ "$(sql "$src" "$db" 'SELECT count(*) FROM sessions WHERE revokedat IS NULL')" == 3 ]]
[[ "$(sql "$dst" "$db" 'SELECT count(*) FROM sessions WHERE revokedat IS NULL')" == 0 ]]
[[ "$(sql "$dst" "$db" "SELECT count(*) FROM pg_constraint WHERE contype IN ('f','x') AND NOT convalidated")" == 0 ]]
[[ "$(sql "$dst" "$db" 'SELECT count(*) FROM clinical_candidate.evolution_versions')" == 2 ]]
[[ "$(sql "$dst" "$db" 'SELECT count(*) FROM clinical_candidate.epicrises')" == 1 ]]
echo 'Authenticated encrypted copy restored into independent synthetic PostgreSQL; all prior sessions revoked.'
