#!/bin/sh
# Saves a copy of the database to the backup folder on a schedule and keeps the newest ones.
# Settings (all optional): BACKUP_INTERVAL_HOURS (default 6), BACKUP_KEEP (default 56 files, i.e. 14 days at 6 hours).
# An empty database is never saved, so a reset can never push your good backups out.
set -u
DIR="${BACKUP_DIR:-/backups}"
HOURS="${BACKUP_INTERVAL_HOURS:-6}"
KEEP="${BACKUP_KEEP:-56}"
mkdir -p "$DIR"

while true; do
  rows=$(psql -tA -c "select (select count(*) from core_package) + (select count(*) from auth_user)" 2>/dev/null || echo 0)
  if [ "${rows:-0}" = "0" ]; then
    echo "[backup] database is empty, skipped. Trying again in 5 minutes."
    sleep 300
    continue
  fi
  stamp=$(date -u +%Y%m%d_%H%M%S)
  tmp="$DIR/.partial_$stamp"
  if pg_dump -Fc -f "$tmp" && pg_restore -l "$tmp" >/dev/null 2>&1; then
    mv "$tmp" "$DIR/otw_$stamp.dump"
    echo "[backup] saved otw_$stamp.dump"
    n=0
    for f in $(ls -1t "$DIR"/otw_*.dump); do
      n=$((n + 1))
      [ "$n" -gt "$KEEP" ] && rm -f "$f"
    done
  else
    rm -f "$tmp"
    echo "[backup] FAILED, will retry in 5 minutes."
    sleep 300
    continue
  fi
  sleep $((HOURS * 3600))
done
