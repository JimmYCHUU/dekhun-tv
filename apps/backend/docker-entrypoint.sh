#!/bin/sh
set -e

echo "� Generating Prisma Client..."
npx prisma generate 2>&1

# Apply committed migrations rather than `db push --accept-data-loss`.
# `db push` diffs the schema straight onto the database and, with that flag,
# silently drops columns it thinks are surplus — including ones another
# developer added in a migration you have not pulled yet. Now that
# prisma/migrations exists, dev should exercise the same path production does.
echo "🔄 Applying database migrations..."
npx prisma migrate deploy 2>&1 || echo "⚠️  Migrations failed — the API will not work until this is resolved"

echo "🌱 Running seed script..."
npx ts-node --compiler-options '{"module":"commonjs"}' prisma/seed.ts 2>&1 || echo "⚠️  Seed script skipped"

echo "🚀 Starting application..."
exec "$@"
