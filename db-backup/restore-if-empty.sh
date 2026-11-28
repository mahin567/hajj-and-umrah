#!/bin/sh
# Runs once at every start, BEFORE Django. If the database is empty (a new or reset volume, `docker compose down -v`,
# a wiped server) and a backup exists, the newest good backup is restored automatically.
# If the database already has data, it does nothing. Needs PGHOST, PGUSER, PGDATABASE, PGPASSWORD.
set -u
DIR="${BACKUP_DIR:-/backups}"

# Safety: if the database cannot be reached we cannot tell whether it is empty, so never restore over it.
if ! psql -tA -c "select 1" >/dev/null 2>&1; then
  echo "[restore] cannot connect to the database: not restoring anything." >&2
  exit 1
fi

# "Has data" = the packages table exists and holds at least one package or one login user.
has_table=$(psql -tA -c "select to_regclass('public.core_package') is not null" 2>/dev/null)
rows=0
if [ "$has_table" = "t" ]; then
  rows=$(psql -tA -c "select (select count(*) from core_package) + (select count(*) from auth_user)" 2>/dev/null || echo 0)
fi
if [ "${rows:-0}" != "0" ]; then
  echo "[restore] database has data ($rows rows): nothing to restore."
  exit 0
fi

echo "[restore] database is empty."
found=0
for f in $(ls -1t "$DIR"/otw_*.dump 2>/dev/null); do
  found=1
  if ! pg_restore -l "$f" >/dev/null 2>&1; then echo "[restore] $f is damaged, trying an older one."; continue; fi
  echo "[restore] restoring $f ..."
  if pg_restore --clean --if-exists --no-owner --no-privileges --single-transaction -d "$PGDATABASE" "$f"; then
    echo "[restore] done."
    exit 0
  fi
  echo "[restore] $f failed, trying an older one."
done
[ "$found" = "0" ] && echo "[restore] no backup found: starting fresh." || echo "[restore] no backup could be restored: starting fresh."
exit 0   # never block the site from starting
