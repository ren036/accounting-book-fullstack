#!/usr/bin/env bash
set -euo pipefail
umask 077

if [[ $# -ne 1 ]]; then
  printf 'Usage: bash deploy/backup.sh BACKUP_DIRECTORY\n' >&2
  exit 2
fi

mkdir -p -- "$1"
backup_dir=$(cd -- "$1" && pwd)
cd -- "$(dirname -- "$0")/.."
timestamp=$(date -u +%Y%m%dT%H%M%SZ)
temporary=$(mktemp "$backup_dir/.accounting-book-$timestamp.XXXXXX")
trap 'rm -f -- "$temporary"' EXIT

docker compose --env-file "${ACCOUNTING_ENV_FILE:-deploy/.env}" -f compose.prod.yaml \
  exec -T db pg_dump --username=accounting_book --dbname=accounting_book --format=custom > "$temporary"
backup_file="$backup_dir/accounting-book-$timestamp-${temporary##*.}.dump"
mv -- "$temporary" "$backup_file"
printf '%s\n' "$backup_file"
