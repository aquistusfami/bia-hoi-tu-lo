#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
export POSTGRES_PASSWORD="$(openssl rand -hex 18)" SEED_PASSWORD="$(openssl rand -hex 12)" SEED_PIN=2468
container=$(docker run --rm -d -e POSTGRES_PASSWORD -p 127.0.0.1::5432 postgres:17-alpine)
trap 'docker stop "$container" >/dev/null' EXIT
port=$(docker port "$container" 5432/tcp | cut -d: -f2)
export DATABASE_URL="postgresql://postgres:$POSTGRES_PASSWORD@127.0.0.1:$port/postgres"
for i in {1..60}; do
  if docker exec "$container" pg_isready -h 127.0.0.1 -U postgres >/dev/null; then break; fi
  sleep 0.5
done
npx prisma migrate deploy
npx prisma db seed
TV1_ISOLATED=1 npm run test:e2e
