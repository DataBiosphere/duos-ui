# Development

## Dev Container

If you use Visual Studio Code (VSCode) and Docker, you can use the Dev Container configuration. The container makes the local config files for you. When the container is created, it runs `scripts/setup-devcontainer.sh`, which installs gcloud, asks for a gcloud login, and runs [render-configs.sh](scripts/render-configs.sh) with all write options. Every new or rebuilt container starts from scratch and makes all files again.

1. Connect the host to the non-split Broad VPN. Make sure that the host's git credentials can read `broadinstitute/terra-helmfile`. VSCode shares them with the container.

2. Open the project in VSCode. When the notification in the bottom right corner asks about the Dev Container, click "Reopen in container".

3. When the setup script asks for the gcloud login, complete it in the browser that opens.

4. If the setup fails (for example, the VPN is down), fix the issue. Then rebuild the container, or run the script again. Every 3 months the certs rotate. Run the script again to make all files again:

   ```sh
   ./scripts/setup-devcontainer.sh
   ```

If you do not use the Dev Container, follow [Local Setup](#local-setup) and run `render-configs.sh` yourself.

## Local Setup

Alternatively, you may install DUOS locally.

1. Install Node LTS, but verify the [version of Node declared in the Dockerfile](https://github.com/DataBiosphere/duos-ui/blob/develop/Dockerfile#L2) and install that when setting up. You can install it with [Volta](https://docs.volta.sh/guide/understanding) or NVM.

```
volta install node@26.4.0
```

2. Next, install the project dependencies.

```
pnpm install
```

3. Ensure you are connected to the Broad VPN. Copy the configuration files and certificates locally by running the [render-configs.sh](scripts/render-configs.sh) script. By default, the DUOS UI points to the dev environment.

```sh
./scripts/render-configs.sh --write_env true --write_config true --write_site_conf true
```

### Notes on `render-configs`:

* Ensure that `HOST` is not set in your shell environment, as it will override the value in `.env.local`.  You can check like so: `env | grep HOST=`.
* **BFF env vars**: `--write_env true` also fetches the Azure B2C client secret from the dev cluster
(`duos-azure-client-secret` in the `terra-dev` namespace, base64-decoded — the decode matters: the wrapped
`.data` value fails at the token exchange with `AADB2C90081: client_secret does not match`) and generates a
`DUOS_SESSION_SECRET`. An existing `.env.local` is backed up to `.env.local.bak` and its values (DB
credentials, redirect URI, etc.) are carried forward, so it's safe to re-run on cert rotation. The
consent DB user/password are fetched from the dev cluster's `consent-secrets` secret (keys
`databaseUser`/`databasePassword`) when not already set, and `DUOS_DB_NAME` defaults to `consent`
(its name in every environment) — a fresh run produces a fully populated `.env.local` with nothing
left to fill in by hand. See [.env.example](.env.example) for what each variable means.
* **Development against other envs**: If you want to point to other envs, you can populate public/config.json with the values from any
environment by looking at the deployed configs in https://duos-k8s.dsde-{%ENV%}.broadinstitute.org/config.json where
{%ENV%} is any of `dev`, `staging`, `alpha`, or `prod`. Remember to set the `env` value appropriately, for example,
`dev`. Certain features are available only in specific environments. Setting the `env` value to the desired environment
will simulate it for local development.
* **Refresh certs on rotation**: render-config.sh populates local certificate files. The certificates are rotated every
3 months and can be repopulated by re-running the script. Again, you'll need to be on the broad VPN.

```sh
./scripts/render-configs.sh
```

4. Ensure that your `/etc/hosts` file has an entry for `local.dsde-dev.broadinstitute.org`

```properties
127.0.0.1	local.dsde-dev.broadinstitute.org
```

5. Make sure that `site.conf` is in the project root. `docker compose` mounts it into the httpd proxy. The `--write_site_conf true` option in step 3 renders it from the [terra-helmfile duos chart template](https://github.com/broadinstitute/terra-helmfile/blob/master/charts/duos/templates/_site.conf.tpl), so the local proxy sends the same security headers as the deployed one. The option needs read access to `broadinstitute/terra-helmfile`, with either git HTTPS credentials or a GitHub SSH key. The script tries HTTPS first, then SSH. When the template changes, run `./scripts/render-site-conf.sh` to render `site.conf` again. This script does not need the VPN. Do not copy `site.conf` from a bucket or edit it by hand, because that copy drifts from the deployed config.

6. Start the development server. Choose the command for your task:

   | Task | Command |
   |---|---|
   | UI work that does not need the server | `pnpm start` |
   | Work that needs the BFF (sessions, cookies, sign-in, the API proxy) | `pnpm run start:bff`. See [Run with the BFF enabled](#run-with-the-bff-enabled). |

   **Frontend only (default — fastest HMR):**

   ```shell
   pnpm start
   ```

   Runs Vite's standalone dev server on port 3000 with native hot-module reloading. Use this for
   day-to-day UI work. The Fastify server is not involved, so sessions, cookies, auth callbacks, and
   the API proxy are not exercised. It serves HTTPS from `server.key`/`server.crt` and opens the
   browser automatically.

## Run with the BFF enabled

There are four methods. **Use them in this order of preference.**

| Order | Method | Command | After a code change | Database |
|---|---|---|---|---|
| **1 — Preferred** | [The BFF on the host, with hot reload](#method-1-preferred-the-bff-on-the-host-with-hot-reload) | `pnpm run start:bff` | **Nothing. The browser updates immediately.** | One database service from method 2, 3, or 4 |
| 2 | [Docker compose with a local Consent stack](#method-2-docker-compose-with-a-local-consent-stack) | `docker compose` with `docker-compose.consent.yaml` | Build the image and restart the containers | The Postgres of the local Consent stack |
| 3 | [Docker compose with the bundled Postgres](#method-3-docker-compose-with-the-bundled-postgres) | `docker compose` with no `-f` option | Build the image and restart the containers | A bundled Postgres that loads a Consent dump |
| 4 — Last | [Docker compose with the remote dev database](#method-4-docker-compose-with-the-remote-dev-database) | `docker compose` with `docker-compose.cloudsql.yaml` | Build the image and restart the containers | The **shared** dev database |

> **Use method 1 for daily work.** It is the only method that shows a code change without a build.
> Methods 2, 3, and 4 run the `duos:latest` image with `NODE_ENV=production` behind the httpd proxy, as a
> deployment does. Use them only when you must test the container, the proxy, or the production build.

Each subsection gives the full command. The app is at https://local.dsde-dev.broadinstitute.org/ in every
method. The one exception is method 1 on Linux, which uses port 3000.

### Method 1 (preferred): the BFF on the host with hot reload

```shell
pnpm run start:bff
```

The Fastify server runs on the host with Vite's HMR middleware embedded. A change in `src/` reaches
the browser as a Vite hot update, and the server does not restart. A change in `server/src/`
restarts the server; sessions stay, because Postgres holds them. No build step and no container
restart are necessary.

`start:bff` runs `pnpm run start:server` (`tsx watch` on `server/src/index.ts`) with the settings
that a host-run BFF needs, so `.env.local` can stay as docker compose wants it. The script sets
these variables unless your shell already exports them. A variable in the environment wins over the
same variable in `.env.local`.

| Variable | Value |
|---|---|
| `PORT` | `443` |
| `DUOS_DB_HOST` | `localhost` |
| `DUOS_DB_SSL` | `false` |
| `DUOS_OAUTH_REDIRECT_URI` | `https://local.dsde-dev.broadinstitute.org/auth/callback` |
| `DUOS_POST_LOGOUT_REDIRECT_URI` | `https://local.dsde-dev.broadinstitute.org/post-logout` |

Port 443 lets the server use the portless redirect URIs, which B2C has for every local setup. The
server serves HTTPS from `server.key`/`server.crt` and opens the browser automatically.

Before you run it:

1. Set `bffEnabled` to `true` in `public/config.json`. If it is `false`, the server starts in
   the legacy flow.
2. Make sure that port 443 is free. The docker compose `proxy` container uses it, so stop that
   container first. macOS lets a process without root listen on port 443. Linux does not; there,
   export `PORT=3000` and the two `:3000` redirect URIs before you run the script.
3. Put Postgres on `localhost:5432`. This method has no database of its own. Start only the
   database service of one docker compose method, not `app` and `proxy`. Use this order of
   preference:

   | Order | Database | Command | Before you start it |
   |---|---|---|---|
   | 1 | Local Consent stack | Start the `consent` compose stack. Its `sqlproxy` publishes the port already. | Set the `DUOS_DB_*` values from [method 2](#method-2-docker-compose-with-a-local-consent-stack). |
   | 2 | Bundled Postgres | `docker compose --env-file .env.local up -d db` | Put the dump from [method 3](#method-3-docker-compose-with-the-bundled-postgres) in place. |
   | 3 | Remote dev database | Start the proxy alone. See the command below this table. | Do the prerequisites from [method 4](#method-4-docker-compose-with-the-remote-dev-database). |

   > **WARNING:** with the remote dev database, the BFF writes `user_sessions` rows into the
   > **shared dev database**, as method 4 does.

   For the remote dev database, connect to the non-split Broad VPN first. Then start the proxy
   alone, without `app` and `proxy`:

   ```shell
   docker compose --env-file .env.local -f docker-compose.yaml -f docker-compose.cloudsql.yaml up -d cloudsql-proxy
   ```

   Make sure that the proxy is up before you sign in:

   ```shell
   docker compose --env-file .env.local -f docker-compose.yaml -f docker-compose.cloudsql.yaml ps cloudsql-proxy
   ```

   The status must show `healthy`, not `Restarting`. The server starts without a
   database, so a proxy that is down shows only at sign-in, as `ECONNREFUSED` on port 5432. The
   usual cause is a wrong `CLOUDSQL_INSTANCE` value. To find the cause, replace `ps` with `logs`
   in the command above.

`pnpm run start:server` is the script below `start:bff`. It serves on port 3000 and takes every
value from `.env.local`. With `bffEnabled` set to `true`, it needs `DUOS_DB_HOST` there. For the
redirect variables, see [Environment variables](#environment-variables).

### Docker compose: setup for methods 2, 3, and 4

Update your local `docker-compose.yaml` file to mount the preferred `config.json` file in app volumes. Remember to set
the `env` value appropriately, for example, `dev`. Certain features are available only in specific environments. Setting
the `env` value to the desired environment will simulate it for local development.

```yaml
    volumes:
      - ./public/config.json:/usr/src/app/build/config.json
```

Build:

```shell
docker build . -t duos --platform linux/amd64
```

The `app` service runs the `duos:latest` image. After each code change, run the build command again. Then run the
`docker compose ... up -d` command of your method again; Compose makes the `app` container again from the new image.

The three methods are split across four compose files (`docker-compose.yaml` is the shared base; the
`docker-compose.consent.yaml`, `docker-compose.override.yaml` and `docker-compose.cloudsql.yaml` files each add the
bits specific to one method).

`--env-file .env.local` is required in every method — the `${VAR:?...}` placeholders in these compose files are resolved
by Compose's own YAML interpolation, which only reads a file literally named `.env` by default, and that name is
reserved for real secrets (see `.gitignore`).

### Method 2: docker compose with a local Consent stack

```shell
docker compose --env-file .env.local -f docker-compose.yaml -f docker-compose.consent.yaml up -d
```

DUOS shares the database with Consent instead of using its own bundled Postgres.

Real deployments run the BFF's `user_sessions` table in the same Postgres consent already uses, not a separate database — the `consent` schema's default role (`consent`) resolves unqualified table names (like `user_sessions`) to the `consent` schema automatically via Postgres's `"$user"` search_path convention, so no extra config is needed to point this app's BFF at a local `consent` compose checkout's database instead of the bundled one:

1. Start (or leave running) `consent`'s own compose stack — its `sqlproxy` service already publishes Postgres on host port 5432.
2. In this repo's `.env.local`, set:
   ```properties
   DUOS_DB_NAME=consent
   DUOS_DB_USER=consent
   DUOS_DB_PASSWORD=            # must match consent's sqlproxy password
   ```
   `docker-compose.consent.yaml` already defaults `DUOS_DB_HOST` to `host.docker.internal`; only set it in `.env.local` if you need something else.
3. Run the command above with both compose files. Passing explicit `-f` files opts out of the automatic
   `docker-compose.override.yaml` merge, so the bundled `db` service is never defined and can't fight consent's
   `sqlproxy` for host port 5432.

`host.docker.internal` resolves out of the box on Docker Desktop (Mac/Windows); `docker-compose.consent.yaml` also
sets `extra_hosts` so it resolves on native Linux Docker too.

consent's own `app` service also publishes host port 8080, which would otherwise collide with this repo's `app`. To avoid that, this repo's `app` publishes to `DUOS_HOST_PORT` (`18080` by default) instead of `8080` — only the host-side port changes; the container still listens on `PORT` internally, so `proxy`'s routing to `app:8080` is unaffected. You shouldn't need to hit `app` directly at all (go through `proxy` at https://local.dsde-dev.broadinstitute.org/), but `curl localhost:18080/health` works if you want to bypass the proxy. Override `DUOS_HOST_PORT` in `.env.local` if `18080` is also taken.

### Method 3: docker compose with the bundled Postgres

```shell
docker compose --env-file .env.local up -d
```

A bundled Postgres stands in for the consent DB. Compose automatically merges in `docker-compose.override.yaml`
whenever it's present alongside `docker-compose.yaml` and no `-f` flags are given, which is what adds the bundled `db`
service here.

This method requires a consent database dump (which includes the BFF `user_sessions` table) at
`config/consentdb.sql` before first start — the file is gitignored and nothing provisions it automatically. If it's
missing, Docker silently creates a directory at that path and the stack comes up green with an *empty* database;
the first session write then fails with "relation user_sessions does not exist".

The bundled `db` service runs `postgres:18.7-alpine`. Consent's `scripts/export-db.sh` makes the dump with the
`pg_dump` 18 client. Postgres 16 cannot load that dump, because the dump sets `transaction_timeout`.

### Method 4: docker compose with the remote dev database

```shell
docker compose --env-file .env.local -f docker-compose.yaml -f docker-compose.cloudsql.yaml up -d
```

The BFF reaches the remote dev consent database through a Cloud SQL Auth Proxy container.

> **WARNING:** this method writes the BFF's `user_sessions` rows into the **shared dev database** that the deployed dev
> environment uses. Do not use it for destructive experiments.

Connect to the non-split Broad VPN each time, before you start the proxy.

Prerequisites, all one-time:

1. Run `gcloud auth application-default login`. Your account needs two roles on `broad-dsde-dev`: Cloud SQL Client,
   which the proxy uses, and Secret Manager Secret Accessor on the `consent-postgres-creds` secret, which the
   `gcloud secrets` command in step 2 needs.
2. Add the instance connection name to `.env.local`:
   ```properties
   CLOUDSQL_INSTANCE=broad-dsde-dev:us-central1:<instance_name>
   ```
   Read `<instance_name>` with:
   ```shell
   gcloud --project broad-dsde-dev secrets versions access latest --secret=consent-postgres-creds | jq -r .instance_name
   ```
3. Set `DUOS_DB_NAME`, `DUOS_DB_USER` and `DUOS_DB_PASSWORD` in `.env.local` to the dev values. `render-configs.sh
   --write_env true` fetches the user and password from the dev cluster when they are unset.

The overlay sets `DUOS_DB_HOST` to `cloudsql-proxy` and `DUOS_DB_SSL` to `false`; the proxy encrypts the link to Cloud
SQL itself. The proxy publishes port 5432 on the host loopback address only, so `pnpm run start:bff` can reach it at
`localhost`. If a `consent` stack holds host port 5432, set `CLOUDSQL_HOST_PORT` in `.env.local` to a free port, then
run `DUOS_DB_PORT=<port> pnpm run start:bff`. Do not change `DUOS_DB_PORT` in `.env.local`: method 3 reads
it for the bundled database.
Optional `GCLOUD_ADC_FILE` and `CLOUDSQL_PROXY_VERSION` override the credentials file and proxy image version; see the
header of `docker-compose.cloudsql.yaml`.

On native Linux Docker, the bind mount keeps the ADC file's host ownership and mode 600, and the proxy image runs as
UID 65532, so the proxy fails with `open /secrets/adc.json: permission denied`. Run it as your own user instead:

```shell
echo "CLOUDSQL_PROXY_USER=$(id -u):$(id -g)" >> .env.local
```

Docker Desktop for Mac maps file ownership and needs no change. `render-configs.sh --write_env true` copies every
variable it does not manage, these included, unchanged when it regenerates `.env.local`.

### Environment variables

The server reads sensitive configuration from `.env.local` in the project root (gitignored). Create this file before running `docker compose up` — `./scripts/render-configs.sh --write_env true` generates it fully populated, including the Azure B2C client secret and consent DB credentials fetched from the dev cluster (see the render-configs notes above). When a value is unset, the script writes the portless HTTPS redirect URI (`https://local.dsde-dev.broadinstitute.org/auth/callback`), which suits docker compose. Values already present in `.env.local` carry forward unchanged, so an existing file keeps whatever it had, including the old `http://...:3000` defaults. Both variants are registered in B2C. If you run `pnpm run start:server`, which serves the BFF on port 3000, set `DUOS_OAUTH_REDIRECT_URI` to `https://local.dsde-dev.broadinstitute.org:3000/auth/callback`. `pnpm start` runs Vite only, has no auth callback, and needs neither. `DUOS_POST_LOGOUT_REDIRECT_URI` (the B2C front-channel logout return URI, `.../post-logout`) follows the same port rule, and B2C requires an exact match against a URI registered on the app registration. When you switch between docker compose and `pnpm run start:server`, update both redirect variables by hand; the script never rewrites a value that is already set. `pnpm run start:bff` removes that step: it serves on port 443, sets the portless variants for its own process, and leaves `.env.local` unchanged. The required variables are:

```properties
# Fastify session
DUOS_SESSION_SECRET=          # random base64 string, e.g.: openssl rand -base64 32
DUOS_SESSION_MAX_AGE_MS=      # cookie max-age in milliseconds (default: 28800000 = 8 hours)

# PostgreSQL connection
# DUOS_DB_HOST is not listed here — it's supplied by whichever method you run
# (see the four methods above). Only docker-compose.consent.yaml honors a value
# set here; the bundled Postgres and Cloud SQL overlays set a fixed hostname
# (db / cloudsql-proxy) that wins over .env.local, and start:bff sets localhost.
DUOS_DB_NAME=                 # database name
DUOS_DB_PORT=5432             # defaults to 5432 if omitted
DUOS_DB_USER=                 # database user
DUOS_DB_PASSWORD=             # database password
```

`NODE_ENV`, `PORT`, and `FASTIFY_LOG_LEVEL` can be overridden at the shell level when running `docker compose up` but have sensible defaults and do not need to be in `.env.local`.

# Testing

See [TESTING.md](TESTING.md) for full testing instructions.

## E2E Tests (Playwright)

See [TESTING.md](TESTING.md#e2e-tests-playwright) for public-spec and full-suite setup.

## Unit & Component Tests (Vitest)

```shell
pnpm test
```
