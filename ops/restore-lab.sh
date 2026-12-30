#!/usr/bin/env bash
set -euo pipefail
umask 077
: "${PG_CONTAINER:?Isolated PostgreSQL container required}"
: "${BACKUP_KEY:?Independent backup key required}"
input="${1:?Encrypted backup required}"
target="${2:?Fresh database name required}"
[[ "$target" =~ ^kine_restore_[a-z0-9_]+$ ]] || { echo 'Only new kine_restore_* laboratory DB allowed'; exit 2; }
root="$(cd "$(dirname "$0")/.." && pwd)"
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
# Authenticate the entire dump BEFORE creating the target DB or streaming into pg_restore.
node "$root/ops/backup-crypto.mjs" decrypt "$input" "$tmp/verified.dump"
# createdb fails if target already exists; never use --clean, DROP, or overwrite source.
docker exec "$PG_CONTAINER" createdb -U kine_admin -T template0 "$target"
docker exec -i "$PG_CONTAINER" pg_restore -U kine_admin -d "$target" --exit-on-error --single-transaction --no-owner --no-privileges < "$tmp/verified.dump"
# Backups must never re-activate old browser sessions after a recovery.
docker exec "$PG_CONTAINER" psql -U kine_admin -d "$target" -v ON_ERROR_STOP=1 -c 'UPDATE sessions SET revokedat=now() WHERE revokedat IS NULL' >/dev/null
echo 'Restore completed in new isolated database; all restored sessions revoked'
