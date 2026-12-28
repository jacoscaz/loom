
# Sage: PostgreSQL / TimescaleDB via Docker

This directory contains the assets required to build and run a Docker container
for Sage's PostgreSQL / TimescaleDB server.

The Docker image built from this directory is based on the official TimescaleDB
Docker image and extends it with the `pg_textsearch` extension.

The result is an image that includes the extensions `timescaledb`, `pg_vector`,
and `pg_textsearch`.

## Databases

The server hosts two databases, both owned by `POSTGRES_USERNAME`:

| Variable | Default | Used by |
| --- | --- | --- |
| `POSTGRES_STORE_DATABASE` | none, required | [@loom/store-postgres] to store sessions |
| `POSTGRES_NOTES_DATABASE` | none, required | [@loom/tool-notes] to store notes |

Both are created when the container starts with an empty data volume. Tables
and extensions are created by Sage at startup.

## Howto

```sh
# Copy .env-example to .env
cp .env-example .env

# Edit .env to set your desired configuration, matching Sage's own .env
vim .env

# Build and start the PostgreSQL container
docker compose up --build -d postgres
```

If the data volume was created before the notes database was introduced, create
the latter by running the following after rebuilding the container. It does
nothing if the database already exists.

```sh
docker compose exec postgres /docker-entrypoint-initdb.d/010_create_notes_database.sh
```

Use `docker-compose.override.yml` to extend the default `docker-compose.yml`
file with custom configuration for your local environment, such as exposing 
the database port to your host machine:

```yaml
services:
  postgres:
    ports:
      - 127.0.0.1:5432:5432
```

Both `.env` and any file matching the `docker-compose.*.yml` pattern will be
ignored by git. For more information, see [Docker Compose overrides].

[@loom/tool-notes]: ../../tool-notes/README.md
[@loom/store-postgres]: ../../store-postgres/README.md
[Docker Compose overrides]: https://docs.docker.com/compose/how-tos/multiple-compose-files/merge/
