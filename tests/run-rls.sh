#!/bin/bash
# Runs the row-level security checks on a throwaway local database.
set -euo pipefail
cd "$(dirname "$0")/.."
sudo service postgresql start
sudo -u postgres psql -v ON_ERROR_STOP=1 -c "drop database if exists seisan_rls_test;"
sudo -u postgres psql -v ON_ERROR_STOP=1 -c "create database seisan_rls_test;"
sudo -u postgres psql -d seisan_rls_test -v ON_ERROR_STOP=1 -f tests/auth_stub.sql
sudo -u postgres psql -d seisan_rls_test -v ON_ERROR_STOP=1 -f supabase/schema.sql
sudo -u postgres psql -d seisan_rls_test -v ON_ERROR_STOP=1 -f tests/rls.sql
echo RLS_OK
