#!/bin/sh
set -e

# Production entrypoint.
#
# The dev entrypoint uses `prisma db push --accept-data-loss`, which is
# destructive and must never run against production data. Here we apply
# committed migrations instead, and we fail hard if they do not apply — a
# container that starts against a schema-less database only produces a stream
# of confusing "relation does not exist" errors at request time.

echo "🔄 Applying database migrations..."
npx prisma migrate deploy

echo "🚀 Starting application..."
exec "$@"
