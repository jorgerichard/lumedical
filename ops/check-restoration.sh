#!/usr/bin/env bash
set -euo pipefail
: "${PG_CONTAINER:?}"
target="${1:?}"
[[ "$target" =~ ^kine_restore_[a-z0-9_]+$ ]] || exit 2
sql(){ docker exec "$PG_CONTAINER" psql -U kine_admin -d "$1" -Atq -v ON_ERROR_STOP=1 -c "$2"; }
for table in users patients professionals appointments evolutions payments reports audit_events; do
  query="SELECT count(*) || ':' || md5(COALESCE(jsonb_agg(to_jsonb(t) ORDER BY id)::text,'')) FROM $table t"
  source="$(sql kine_lab "$query")"; restored="$(sql "$target" "$query")"
  [[ "$source" == "$restored" ]] || { echo "Mismatch: $table"; exit 1; }
  echo "$table: count and content fingerprint match"
done
query="SELECT count(*) || ':' || md5(COALESCE(jsonb_agg(to_jsonb(t) ORDER BY patientid,professionalid)::text,'')) FROM assignments t"
[[ "$(sql kine_lab "$query")" == "$(sql "$target" "$query")" ]]
echo 'assignments: count and content fingerprint match'
# Session identities/hash/timestamps are preserved; recovered sessions all revoked.
query="SELECT count(*) || ':' || md5(COALESCE(jsonb_agg(to_jsonb(t)-'revokedat' ORDER BY tokenhash)::text,'')) FROM sessions t"
[[ "$(sql kine_lab "$query")" == "$(sql "$target" "$query")" ]]
[[ "$(sql "$target" 'SELECT count(*) FROM sessions WHERE revokedat IS NULL')" == "0" ]]
[[ "$(sql kine_lab 'SELECT count(*)>0 FROM sessions WHERE revokedat IS NULL')" == "t" ]]
echo 'sessions: all restored sessions revoked; source sessions unchanged'
[[ "$(sql "$target" 'SELECT count(*) FROM patients')" == "2" ]]
[[ "$(sql "$target" 'SELECT count(*) FROM appointments')" == "1" ]]
[[ "$(sql "$target" 'SELECT count(*) FROM evolutions')" == "1" ]]
[[ "$(sql "$target" "SELECT count(*) FROM reports WHERE status='final'")" == "1" ]]
[[ "$(sql "$target" 'SELECT sum(amount) FROM payments')" == "34900" ]]
[[ "$(sql "$target" "SELECT count(*) FROM pg_constraint WHERE contype='f' AND NOT convalidated")" == "0" ]]
[[ "$(sql "$target" "SELECT count(*) FROM appointments a JOIN evolutions e ON e.appointmentid=a.id JOIN payments p ON p.appointmentid=a.id WHERE a.status='completed' AND e.status='completed' AND p.status='paid' AND p.amount=34900")" == "1" ]]
echo 'Linked care and exact payment verified'
echo 'Restored synthetic clinical flow, exact payment, relational constraints verified'
