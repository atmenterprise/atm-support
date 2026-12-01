# Apps That Matter Support

A React portal for reporting issues with Koonj, ATM Content Studio, and OpenMarkdown. Each report stores the product, summary, description, contact email, and timestamp in PostgreSQL. The user receives a reference after the report is saved.

## Run with Docker Compose

Requires Docker with Compose. On a fresh checkout, generate a local database password and start the stack.

```sh
(umask 077 && printf 'POSTGRES_PASSWORD=%s\n' "$(openssl rand -hex 24)" > .env)
docker compose up --build -d --wait
```

Open [http://localhost:3000](http://localhost:3000). Use `SUPPORT_PORT` in `.env` to set a different host port. PostgreSQL runs on Compose's internal network and keeps its data in the named `postgres-data` volume. `docker compose down` stops the stack and preserves reports.

For a remotely hosted portal, put the app behind an HTTPS reverse proxy. The browser uses a secure context to generate report references. Keep the default loopback binding for a proxy running on the same host.

## Review reports

Operators with access to Docker can list the 50 latest reports and retrieve full details using the reference.

```sh
docker compose exec app npm run issues
docker compose exec app npm run issues -- <reference>
```

Replace the reference placeholder with the actual UUID. Full reports contain contact emails and issue details. The public app exposes an issue submission endpoint and a health check. Operator review uses the CLI.

## Frontend development

With Compose running and Node.js 24 installed, use `npm ci` and `npm run dev`. Vite proxies API calls to the running app at port 3000. Run `npm run build` to check the production frontend build.
