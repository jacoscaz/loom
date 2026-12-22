#!/bin/sh

# Creates the database used by @loom/tool-notes. The one used by
# @loom/store-postgres is created by the base image, see POSTGRES_DB.
#
# Runs automatically when the data volume is first initialized. Does nothing
# if the database already exists, so it can also be run on existing volumes.

set -e

psql -v ON_ERROR_STOP=1 -v name="$POSTGRES_NOTES_DB" \
  --username "$POSTGRES_USER" --dbname "postgres" <<'SQL'
SELECT format('CREATE DATABASE %I', :'name')
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = :'name')
\gexec
SQL

psql -v ON_ERROR_STOP=1 -v name="$POSTGRES_STORE_DB" \
  --username "$POSTGRES_USER" --dbname "postgres" <<'SQL'
SELECT format('CREATE DATABASE %I', :'name')
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = :'name')
\gexec
SQL
