#!/bin/sh

# Creates the databases used by @loom/tool-notes, @loom/store-postgres and
# @loom/tool-cron. The database named by POSTGRES_DB is created by the base
# image.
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

psql -v ON_ERROR_STOP=1 -v name="$POSTGRES_CRON_DB" \
  --username "$POSTGRES_USER" --dbname "postgres" <<'SQL'
SELECT format('CREATE DATABASE %I', :'name')
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = :'name')
\gexec
SQL
