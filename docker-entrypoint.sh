#!/bin/sh
set -eu

mkdir -p "${STORAGE_DIR:-/app/data/uploads}"

if [ -n "${DATABASE_URL:-}" ]; then
  case "$DATABASE_URL" in
    file:*)
      db_path="${DATABASE_URL#file:}"
      db_path="${db_path%%\?*}"
      if [ -n "$db_path" ] && [ "$db_path" != ":memory:" ]; then
        mkdir -p "$(dirname "$db_path")"
      fi
      ;;
  esac
fi

node /app/prisma-cli/node_modules/prisma/build/index.js db push \
  --schema=/app/prisma/schema.prisma \
  --skip-generate

node /app/prisma/seed.cjs

exec node /app/server.js
