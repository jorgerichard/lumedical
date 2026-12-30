#!/usr/bin/env bash
set -euo pipefail
umask 077
: "${PG_CONTAINER:?Isolated PostgreSQL container required}"
: "${BACKUP_KEY:?Independent backup key required}"
output="${1:?Provide a new encrypted backup path}"
root="$(cd "$(dirname "$0")/.." && pwd)"
# Store only ciphertext from PostgreSQL's consistent logical snapshot, never a plaintext dump.
stage="$(mktemp -d "$(dirname "$output")/.ktbak.XXXXXX")"; trap 'rm -rf "$stage"' EXIT
docker exec "$PG_CONTAINER" pg_dump -U kine_admin -d kine_lab -Fc --no-owner --no-privileges | node "$root/ops/backup-crypto.mjs" encrypt - "$stage/dump.enc"
# Publish only if both pg_dump and encryption succeeded; exclusive link avoids override.
ln -- "$stage/dump.enc" "$output"
echo 'Verified pipeline published encrypted backup' 
