#!/bin/sh
set -e
# Apply pending migrations before starting; optionally load demo data.
alembic upgrade head
if [ "${SEED_DEMO_DATA:-false}" = "true" ]; then
  python -m app.seed
fi
exec "$@"
