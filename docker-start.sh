#!/bin/sh
set -e

echo "[start] applying migrations..."
npx drizzle-kit migrate

# The demo seed is for local development only (`npm run db:seed`). It runs
# whenever no band exists, so in production it would re-create a fake demo
# band after a leader deleted their last real one.
if [ "$NODE_ENV" != "production" ]; then
  echo "[start] seeding (no-op if data already exists)..."
  npx tsx src/db/seed.ts
fi

echo "[start] starting Next.js..."
exec npx next start -p "${PORT:-3000}"
