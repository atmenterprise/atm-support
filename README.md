# Apps That Matter Support

A help desk for Apps That Matter products. Customers submit requests and follow the conversation with the support team. Agents work tickets from shared views. Everyone can browse the knowledge base.

- **Help centre** (`/`, `/kb`): ask ATM Assist, browse the knowledge base or fill in a request form, with or without an account.
- **ATM Assist** (`/assist`): customers describe the problem in their own words. The assistant suggests knowledge base articles that might fix it, and fills in a ticket draft beside the conversation as it learns the product, version, severity and details. The customer can correct any field, then create the ticket in one step or say the problem is solved. The answers come from your own AI agent if you connect one (see [Connect an AI agent](#connect-an-ai-agent)); otherwise built-in rules answer.
- **Requests and tickets** (`/new`, `/tickets`, `/tickets/<number>`): each ticket records the product impacted, product version, type, severity, status, assigned support person and linked GitHub issues or pull requests, along with a conversation.
- **Conversation**: replies are written in Markdown, with code blocks, and can include images and files. You can upload them with the toolbar, paste them, or drop them in. The support team can also add internal notes that the requester never sees. Each change to a ticket is recorded in its conversation, visible to the support team only.
- **On tickets**, ATM Assist posts a welcome reply on each new request with knowledge base articles that match it, or, for a ticket created from a conversation, the articles it already suggested, plus an internal note with the conversation. Agents can also ask it for an internal triage note, which flags a missing version, steps or error message, a high-severity ticket with nobody assigned, a missing GitHub link, or a credential pasted into the conversation. It uses rules, not an AI model, and never changes a ticket's fields.

## Connect an AI agent

ATM Assist asks an agent what to say on each customer turn. Run your agent as an HTTP service and set:

| Variable | Meaning |
| --- | --- |
| `AGENT_URL` | Where the portal POSTs each turn. Unset: the built-in rules agent answers. |
| `AGENT_TOKEN` | Optional bearer token sent to the agent. |
| `AGENT_TIMEOUT_MS` | How long to wait for an answer, default `20000`. |

The agent replies to the customer and returns changes to the ticket draft, article suggestions and quick-reply buttons. The portal validates every answer: fields the customer edited themselves are never overwritten. Only the customer can create the ticket. If the agent fails or times out, the rules agent answers that turn. [docs/agent-api.md](docs/agent-api.md) describes the request and response.

## Roles

| Role | Can |
| --- | --- |
| `customer` | Submit requests, see and reply to their own tickets, and update the version and GitHub links on them. |
| `agent`, `admin` | See every ticket, change any property, assign tickets, reply, add internal notes, and ask ATM Assist. |
| `bot` | Used by ATM Assist only. |

A requester's reply reopens a ticket that is pending or solved. An agent's public reply to an unassigned ticket assigns it to them. Agents choose the status their reply is submitted as.

Manage users with the CLI:

```sh
npm run docker -- exec app npm run users
npm run docker -- exec app npm run users -- sam@example.com --role agent --name "Sam Support"
```

## Products and knowledge base

The portal reads its content from `data/`, so neither list is hardcoded in the app.

- **`data/products.json`** lists the products. Only products with `"active": true` appear on the request form. To retire a product, set `active` to `false` rather than deleting it: tickets already raised for it keep showing its name. Keep `id` values stable, because they're stored with each ticket. The optional `versions` list (newest first) is offered as suggestions in the Version field. Product icons live in `public/`.
- **`data/knowledge-base/*.md`** holds one article per file. The file name is the article's URL slug. Each file starts with front matter:

  ```markdown
  ---
  title: Article title
  summary: One sentence shown in the article list.
  product: koonj        # optional: a product id; omit for a general article
  updated: 2026-12-17
  ---
  ```

The server validates both at startup and refuses to start if they're malformed. Restart the app after changing them, or redeploy on Vercel. To change them without rebuilding the Docker image, mount a directory with the same layout and set `DATA_DIR` to its path.

## Attachments

Signed-in users can attach PNG, JPEG, GIF and WebP images, and text, log, CSV, JSON, YAML, PDF, ZIP and gzip files, up to 4 MB each (Vercel refuses larger request bodies). Files are stored in PostgreSQL and only served to people who can see the ticket. Attachments on internal notes are only served to the support team. SVG and HTML are refused, and every file is served with a sandboxing Content Security Policy. Uploads that are never used in a message are deleted once they're a day old: when the app starts under Docker, and by a daily cron job on Vercel.

Message text is rendered from Markdown and sanitized in the browser. Images in messages must be attachments from this portal.

## Accounts

Authentication isn't implemented yet. Until it is, nobody can sign in, the ticket pages ask the user to sign in, and anyone can still submit a request without an account.

To add authentication, change `server/lib/auth.js`: resolve the user from the request in `currentUser()` and set `signInAvailable` to `true`. Then implement the `POST` and `DELETE` handlers for `/api/session` in `server/routes/account.js`. The pages and other endpoints depend only on that interface.

A ticket belongs to a user when they raised it while signed in. Requests sent before the user had an account, or logged by an agent on their behalf, are matched by contact email, so the identity provider must verify email addresses.

### Develop signed-in features

Set `DEV_USER_EMAIL` in `.env` to treat every request as that user, and `DEV_USER_ROLE` to `customer`, `agent` or `admin` (default `admin`). The account menu then lists every user under **Development: view as**, so you can switch between the customer and agent sides of a conversation. Use this only on your own machine: anyone who can reach the server can act as any user. The app refuses to run on Vercel with `DEV_USER_EMAIL` set.

## Project layout

```
api/index.js            Vercel serverless function: the Express API
server/
  app.js                builds the Express app (no port, no migrations)
  index.js              long-running server for Docker and local use
  db/                   connection pool, schema.sql, migrate.js, cleanup.js
  lib/                  auth, catalog loading, errors
  routes/               account, attachments, tickets, assistant
  assist/               ATM Assist: replies, agent connection, rules agent
  cli/                  npm run users / npm run issues
src/
  components/ui/        design-system primitives (button, card, select…)
  components/layout/    app shell, page header, theme toggle
  components/common/    shared pieces (avatar, load state, markdown editor…)
  components/tickets/   ticket badges, fields and the assistant draft panel
  lib/  pages/          client helpers and one file per route
data/                   products and knowledge base articles
deploy/docker/          Dockerfile, its ignore file and compose.yaml
vercel.json             Vercel build, function, rewrite and cron settings
```

## Deploy to Vercel

The frontend is served from Vercel's CDN and the API runs as one serverless function (`api/index.js`). `vercel.json` sends every `/api/*` request to it and every other path without a file extension to the single-page app.

1. **Create a PostgreSQL database** reachable from Vercel, for example Neon or Supabase from the Vercel Marketplace. Use the pooled connection URL if the provider offers one.
2. **Import the repository** in Vercel. `vercel.json` sets the framework, build command and output directory, so leave those settings at their defaults.
3. **Set environment variables** in the project settings:

   | Variable | Meaning |
   | --- | --- |
   | `DATABASE_URL` | PostgreSQL connection URL, with `sslmode=require`. A Marketplace integration sets it (or `POSTGRES_URL`) for you. |
   | `CRON_SECRET` | A random string, such as the output of `openssl rand -hex 24`. Vercel sends it with the daily cleanup job; without it, the job's endpoint is off. |
   | `AGENT_URL`, `AGENT_TOKEN`, `AGENT_TIMEOUT_MS` | Optional, see [Connect an AI agent](#connect-an-ai-agent). Keep the timeout under 30 seconds, the function's time limit. |

   Never set `DEV_USER_EMAIL` on Vercel.
4. **Deploy.** The build runs `npm run migrate` against `DATABASE_URL` and then builds the frontend, so a deployment fails rather than going live against a database it can't use.

Preview deployments migrate whatever database their environment variables point to. Give previews their own database (Neon's Vercel integration can create a branch per preview), or scope `DATABASE_URL` to Production only.

Manage users and tickets with the CLI from your machine by pointing it at the same database:

```sh
DATABASE_URL='postgres://…' npm run users -- sam@example.com --role agent
```

## Run with Docker Compose

Requires Docker with Compose. The Compose files live in `deploy/docker/`; the npm scripts run them from the repository root. On a fresh checkout, generate a local database password and start the stack.

```sh
(umask 077 && printf 'POSTGRES_PASSWORD=%s\n' "$(openssl rand -hex 24)" > .env)
npm run docker:up
```

Open [http://localhost:3000](http://localhost:3000). Use `SUPPORT_PORT` in `.env` to set a different host port. PostgreSQL runs on Compose's internal network and keeps its data in the named `postgres-data` volume. `npm run docker:down` stops the stack and preserves tickets. `npm run docker -- <command>` runs any other Compose command, such as `logs app`. The app updates the database schema when it starts. Existing tickets are numbered from 1001, and the earlier `in_progress` and `resolved` statuses become `open` and `solved`.

For a remotely hosted portal, put the app behind an HTTPS reverse proxy. The browser uses a secure context to generate request references. Keep the default loopback binding for a proxy running on the same host.

## Review tickets from the command line

```sh
npm run docker -- exec app npm run issues
npm run docker -- exec app npm run issues -- <reference>
npm run docker -- exec app npm run issues -- <reference> --status pending
```

A status is one of `new`, `open`, `pending`, `on_hold`, `solved`, or `closed`. Changing a status here doesn't add an entry to the ticket's conversation; use the web app for that.

## Frontend development

With Compose running and Node.js 24 installed, use `npm ci` and `npm run dev`. Vite proxies API calls to the running app at port 3000. Run `npm run build` to check the production frontend build.
