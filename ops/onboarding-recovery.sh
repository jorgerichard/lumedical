#!/usr/bin/env bash
set -euo pipefail
umask 077
root="$(cd "$(dirname "$0")/.." && pwd)"
data=/data/kine-onboarding
[[ -f "$data/seeded" && -f "$data/owner-password" && -f "$data/pgdata/PG_VERSION" ]] || { echo 'Onboarding database not provisioned';exit 2; }
: "${BACKUP_KEY:?Independent backup encryption key required}"
export PGPASSWORD="$(cat "$data/owner-password")"
pg=( -h 127.0.0.1 -U kine_admin )
case "${1:-}" in
 backup)
  output="${2:?Give a new encrypted backup destination}"
  [[ "$output" == /* && "$output" != "$data/pgdata/"* ]] || exit 2
  pg_dump "${pg[@]}" -d kine_onboarding -Fc --no-owner --no-privileges | node "$root/ops/backup-crypto.mjs" encrypt - "$output"
  echo 'Onboarding ciphertext backup created; copy outside the service securely'
 ;;
 restore-lab)
  [[ "${KINE_RESTORE_LAB:-0}" == 1 ]] || { echo 'Restore rehearsal only; never restore into production';exit 2; }
  source="${2:?Encrypted backup required}";target="${3:?New restore database required}"
  [[ "$target" =~ ^kine_restore_[a-z0-9_]+$ ]] || exit 2
  stage="$(mktemp -d)";trap 'rm -rf "$stage"' EXIT
  node "$root/ops/backup-crypto.mjs" decrypt "$source" "$stage/verified.dump"
  createdb "${pg[@]}" -T template0 "$target"
  pg_restore "${pg[@]}" -d "$target" --exit-on-error --single-transaction --no-owner --no-privileges "$stage/verified.dump"
  psql "${pg[@]}" -d "$target" -v ON_ERROR_STOP=1 -c "UPDATE sessions SET revokedAt=now() WHERE revokedAt IS NULL;UPDATE professionals SET inviteHash=NULL,inviteExpiresAt=NULL,inviteDelivery=NULL WHERE userId IS NULL;UPDATE admin_setup SET consumedAt=now() WHERE consumedAt IS NULL;" >/dev/null
  echo 'Authenticated restoration completed; all sessions and pending invitations revoked'
 ;;
 *) echo 'Usage: onboarding-recovery.sh backup|restore-lab';exit 2;;
esac
