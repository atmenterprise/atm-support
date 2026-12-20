# Apps That Matter Support

A help desk for Apps That Matter products. Customers submit requests and follow the conversation with the support team. Agents work tickets from shared views. Signed-in users can browse the knowledge base.

- **Help centre** (`/`, `/kb`): ask ATM Assist or fill in a request form, with or without an account, and browse the knowledge base once signed in. ATM Assist can name articles to anyone, but only signed-in users can open them. The home page and ATM Assist also link to the Discord community and the support email address, both set in `src/lib/contact.js`.
- **ATM Assist** (`/assist`): customers describe the problem in their own words. The assistant suggests knowledge base articles that might fix it, and fills in a ticket draft beside the conversation as it learns the product, version, severity and details. The customer can correct any field, then create the ticket in one step or say the problem is solved. The answers come from your own AI agent if you connect one (see [Connect an AI agent](#connect-an-ai-agent)); otherwise built-in rules answer.
- **Requests and tickets** (`/new`, `/tickets`, `/tickets/<number>`, sign in at `/login` or create an account at `/signup`): each ticket records the product impacted, product version, type, severity, status, assigned support person and linked GitHub issues or pull requests, along with a conversation.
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

## Email notifications

The portal sends email through Gmail SMTP (`server/lib/mailer.js`, messages in `server/lib/emails.js`):

| When | Who gets it |
| --- | --- |
| A ticket is created, from the form or ATM Assist | The admin. Replying goes to the requester. |
| Someone's account is created (their first sign-in with a verified email) | The person (a welcome, saying it's waiting for approval) |
| A new account is waiting for approval | The admin (with a link to the Users page) |
| An admin approves an account as a paid customer, or denies it | The person |
| An admin gives someone a support role (agent or admin), on the Users page or with `npm run users` | The person and the admin |

Mail is sent after the response, so it never slows a request down, and a failed send is logged without failing the request. Without `SMTP_USER` and `SMTP_PASS`, nothing is sent.

### Set up Gmail SMTP

1. Turn on 2-Step Verification for the Gmail account that will send the mail.
2. Create an app password at [Google Account → Security → App passwords](https://myaccount.google.com/apppasswords). Gmail refuses the normal account password over SMTP.
3. Set these environment variables in Vercel, or in `.env` for Docker:

   | Variable | Meaning |
   | --- | --- |
   | `SMTP_USER` | The Gmail address that sends the mail, such as `atmenterprise23@gmail.com`. |
   | `SMTP_PASS` | The 16-character app password. Keep it secret, and mark it **Sensitive** in Vercel. |
   | `ADMIN_EMAIL` | Who hears about new tickets and accounts. Default `atmenterprise23@gmail.com`. |
   | `APP_URL` | The portal's address, for links in the emails. On Vercel it defaults to the production domain. |
   | `MAIL_FROM` | Optional sender name and address. Default `"ATM Support" <SMTP_USER>`. Gmail only sends from the account itself or its aliases. |
   | `SMTP_HOST`, `SMTP_PORT` | Optional. Default `smtp.gmail.com` and `465`. |

Gmail allows about 500 messages a day from a personal account. For more, use Google Workspace or another SMTP provider with the same variables.

## Attachments

Signed-in users can attach PNG, JPEG, GIF and WebP images, and text, log, CSV, JSON, YAML, PDF, ZIP and gzip files, up to 4 MB each (Vercel refuses larger request bodies). Files are stored in PostgreSQL and only served to people who can see the ticket. Attachments on internal notes are only served to the support team. SVG and HTML are refused, and every file is served with a sandboxing Content Security Policy. Uploads that are never used in a message are deleted once they're a day old: when the app starts under Docker, and by a daily cron job on Vercel.

Message text is rendered from Markdown and sanitized in the browser. Images in messages must be attachments from this portal.

## Accounts

People sign up and sign in with [Neon Auth](https://neon.com/docs/auth/overview) (Managed Better Auth) using an email and password. Signed out, people see only the home page.

**How it fits together.** The browser never talks to Neon directly. It signs up, signs in and out through `/api/auth/*` on the portal's own origin (`src/lib/auth-client.js`, `src/lib/session.jsx`), which the server proxies to Neon with `@neon/auth/server` (`server/lib/neon-auth.js`). Neon's session cookies are rewritten as first-party, `HttpOnly`, `SameSite=Lax` cookies, so browsers that block third-party cookies (Safari, Brave, private windows) keep people signed in, and no token is readable by page scripts. On every API request the server looks up the session from those cookies (a signed cache cookie keeps this under a millisecond for 5 minutes, then Neon is asked again), and finds or creates the matching portal user (`server/lib/auth.js`). Pages and routes only see `req.user`.

- **Verified email only.** Tickets are matched to people by email, so the API ignores accounts until their email address is verified. After signing up, people enter the 6-digit code Neon emails them. Without this check, someone could sign up with another person's address and read their tickets.
- **Approval.** The portal is for paying customers. A new account is a guest (`customer`) waiting for approval: it can sign in, read the knowledge base and follow requests raised earlier from its email address, but can't use ATM Assist or raise tickets. The admin is emailed, and the person is told their account is waiting. An administrator then opens **Users** in the sidebar (`/admin/users`) and chooses **Approve as paid** or **Deny**; the person gets an email either way. The same page changes anyone's role later: guest, paid customer, support agent or administrator. Administrators can't change their own role, so there's always someone left to manage users. Administrators can also **delete** an account there (the bin icon, then confirm): their tickets stay, matched to their email, their comments show as from a former user, and their ATM Assist chats are removed. Deleting doesn't remove their Neon sign-in, so if they sign in again they come back as a new account waiting for approval; deny it to keep them out.
- **Roles.** `customer` (guest), `paid` (ATM Assist and tickets), `agent` (works every ticket), `admin` (works every ticket and manages users). Agents and admins see every ticket.
- **The first administrator.** Set `PORTAL_ADMIN_EMAILS` to your email address before you sign up. That account becomes an admin when it links, and you manage everyone else from the Users page.
- **Existing tickets and accounts.** At their first sign-in, a person is linked to the portal user with the same email. Requests they raised without an account then show up for them, and roles given in advance are kept.
- **Password resets** use an emailed code as well.

### Set up Neon Auth

1. In the [Neon Console](https://console.neon.tech), open your project and go to **Auth**. Enable it on the branch your `DATABASE_URL` points to.
2. Under **Configuration**, turn on **Email and password**, and turn on **Verify email at sign-up**. Neon sends the verification and password reset emails.
3. Under **Domains**, add every origin the portal runs on, such as `https://support.example.com` and your Vercel URL. Add `http://localhost:5173` and `http://localhost:3000` for local development.
4. Copy the **Auth Base URL** and set it as `NEON_AUTH_BASE_URL` (`NEON_AUTH_URL` and `VITE_NEON_AUTH_URL`, the name Neon's Vercel integration uses, work too). Set `NEON_AUTH_COOKIE_SECRET` to at least 32 random characters (`openssl rand -hex 32`) and keep it the same across deployments. Both are server-side only: in Vercel's environment variables, or in `.env` for Docker and `npm run dev`.
5. Set `PORTAL_ADMIN_EMAILS` to the first administrator's email address.

Without `NEON_AUTH_BASE_URL` and `NEON_AUTH_COOKIE_SECRET`, nobody can sign in and the sign-in page says accounts aren't available. Session cookies are `Secure`, so outside `localhost` the portal must be served over HTTPS. Neon keeps its own users in the `neon_auth` schema. The portal's `users.auth_id` column holds each person's Neon user id.

### Develop signed-in features

Set `DEV_USER_EMAIL` in `.env` to treat every request as that user instead of signing in, and `DEV_USER_ROLE` to `customer`, `paid`, `agent` or `admin` (default `admin`). The account menu then lists every user under **Development: view as**, so you can switch between the customer and agent sides of a conversation. Use this only on your own machine: anyone who can reach the server can act as any user. The app refuses to run on Vercel with `DEV_USER_EMAIL` set.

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
   | `NEON_AUTH_BASE_URL` | Neon Auth's Auth Base URL, so people can sign up and sign in. See [Set up Neon Auth](#set-up-neon-auth). |
   | `NEON_AUTH_COOKIE_SECRET` | At least 32 random characters (`openssl rand -hex 32`). Signs the session cache cookie. |
   | `PORTAL_ADMIN_EMAILS` | The first administrator's email address. Everyone else is managed on the Users page. |
   | `SMTP_USER`, `SMTP_PASS` | Gmail address and app password for email notifications. See [Set up Gmail SMTP](#set-up-gmail-smtp). |
   | `CRON_SECRET` | A random string, such as the output of `openssl rand -hex 24`. Vercel sends it with the daily cleanup job; without it, the job's endpoint is off. |
   | `AGENT_URL`, `AGENT_TOKEN`, `AGENT_TIMEOUT_MS` | Optional, see [Connect an AI agent](#connect-an-ai-agent). Keep the timeout under 60 seconds, the function's time limit in `vercel.json`. |

   Never set `DEV_USER_EMAIL` on Vercel.
4. **Deploy.** The build runs `npm run migrate` against `DATABASE_URL` and then builds the frontend, so a deployment fails rather than going live against a database it can't use.

Preview deployments migrate whatever database their environment variables point to. Give previews their own database (Neon's Vercel integration can create a branch per preview), or scope `DATABASE_URL` to Production only.

Roles are managed on the Users page. The CLI still works from your machine against the same database, for example to recover admin access:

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
