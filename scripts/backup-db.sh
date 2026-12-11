#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd -- "$SCRIPT_DIR/.." && pwd)"

if [[ -f "$ROOT_DIR/.env" ]]; then
  while IFS= read -r line || [[ -n "$line" ]]; do
    line="${line%$'\r'}"
    [[ -z "$line" || "$line" == \#* || "$line" != *=* ]] && continue
    key="${line%%=*}"
    val="${line#*=}"
    key="$(printf '%s' "$key" | tr -d '[:space:]')"
    if [[ "$val" =~ ^\".*\"$ || "$val" =~ ^\'.*\'$ ]]; then
      val="${val:1:${#val}-2}"
    fi
    [[ -n "$key" ]] && export "$key=$val"
  done < "$ROOT_DIR/.env"
fi

BACKUP_DIR="${BACKUP_DIR:-$ROOT_DIR/backups}"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-14}"
TIMESTAMP="$(date -u +%Y%m%d_%H%M%S)"
OUT_FILE="$BACKUP_DIR/trivamvir_${TIMESTAMP}.sql.gz"
TMP_FILE="${OUT_FILE}.tmp"

mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"

PG_DB="${POSTGRES_DB:-trivamvir}"
PG_USER="${POSTGRES_USER:-trivamvir}"

echo "[$(date -u +%FT%TZ)] Starting PostgreSQL backup -> $OUT_FILE"

if [[ -n "${DATABASE_URL:-}" && "$DATABASE_URL" != *"@db:"* ]]; then
  if ! command -v pg_dump >/dev/null 2>&1; then
    echo "Error: pg_dump is required when backing up an external DATABASE_URL."
    exit 1
  fi
  pg_dump --no-owner --no-privileges "$DATABASE_URL" | gzip -c > "$TMP_FILE"
else
  cd "$ROOT_DIR"
  docker compose --env-file "$ROOT_DIR/.env" exec -T db pg_dump -U "$PG_USER" -d "$PG_DB" --no-owner --no-privileges | gzip -c > "$TMP_FILE"
fi

if [[ ! -s "$TMP_FILE" ]]; then
  rm -f "$TMP_FILE"
  echo "Error: backup output was empty."
  exit 1
fi

mv "$TMP_FILE" "$OUT_FILE"
chmod 600 "$OUT_FILE"

find "$BACKUP_DIR" -maxdepth 1 -type f -name 'trivamvir_*.sql.gz' -mtime "+${RETENTION_DAYS}" -delete

echo "[$(date -u +%FT%TZ)] Backup complete ($(du -h "$OUT_FILE" | cut -f1))."
