#!/usr/bin/env bash
# Applies the Supabase stub, every migration in order, then the SQL tests,
# on a throwaway database. Uses the standard PGHOST / PGPORT / PGUSER /
# PGPASSWORD variables to reach a Postgres server you can create databases on.
set -euo pipefail
DB="jom_test_$$"
psql -d postgres -qc "create database $DB" >/dev/null
trap 'psql -d postgres -qc "drop database if exists $DB" >/dev/null' EXIT
run() { psql -d "$DB" -q -v ON_ERROR_STOP=1 -f "$1"; }
run supabase/tests/00_supabase_stub.sql
for f in supabase/migrations/*.sql; do run "$f"; done
for f in supabase/tests/[1-9]*.test.sql; do echo "== $f"; run "$f"; done
