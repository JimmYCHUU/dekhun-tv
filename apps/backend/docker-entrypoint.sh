#!/bin/sh
set -e

echo "� Generating Prisma Client..."
npx prisma generate 2>&1

echo "🔄 Pushing schema to database..."
npx prisma db push --accept-data-loss 2>&1 || echo "⚠️  Prisma db push had issues"

echo "🌱 Running seed script..."
npx ts-node --compiler-options '{"module":"commonjs"}' prisma/seed.ts 2>&1 || echo "⚠️  Seed script skipped"

echo "🚀 Starting application..."
exec "$@"
