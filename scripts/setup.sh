#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")/.."
if [ -z "${DATABASE_URL:-}" ]; then
  export PATH="/Library/PostgreSQL/18/bin:$PATH"
  mkdir -p .local
  chmod 700 .local
  if [ ! -f .local/password ]; then openssl rand -hex 24 > .local/password; chmod 600 .local/password; fi
  if [ ! -f .local/pg/PG_VERSION ]; then
    initdb -D .local/pg -U pathways --pwfile=.local/password --auth=scram-sha-256 --encoding=UTF8 --locale=C >/dev/null
  fi
  if ! pg_ctl -D .local/pg status >/dev/null; then
    pg_ctl -D .local/pg -l .local/postgres.log -o "-p 55439 -h 127.0.0.1 -k /tmp" start
  fi
  export DATABASE_URL="postgresql://pathways:$(cat .local/password)@127.0.0.1:55439/postgres"
  (umask 077; echo "DATABASE_URL=$DATABASE_URL" > .env)
fi
npx prisma generate
npx prisma migrate deploy
npm run build
