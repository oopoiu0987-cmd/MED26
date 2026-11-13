#!/usr/bin/env bash
set -euo pipefail
# Run against a disposable local postgres container, never a remote project.
container="${1:-med26-phase7-db}"
docker exec -i "$container" psql -U postgres -d "${2:-postgres}" -v ON_ERROR_STOP=1 < tests/bootstrap.sql
for migration in supabase/migrations/*.sql; do
  docker exec -i "$container" psql -U postgres -d "${2:-postgres}" -v ON_ERROR_STOP=1 < "$migration"
done
for test in supabase/tests/*.sql; do
  docker exec -i "$container" psql -U postgres -d "${2:-postgres}" -v ON_ERROR_STOP=1 < "$test"
done
