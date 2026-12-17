# Apps That Matter Support

A help desk for Apps That Matter products. Customers submit requests and follow the conversation with the support team. Agents work tickets from shared views. Everyone can browse the knowledge base.

- **Help centre** (`/`, `/kb`): search the knowledge base or submit a request, with or without an account.
- **Requests and tickets** (`/new`, `/tickets`, `/tickets/<number>`): each ticket records the product impacted, product version, type, severity, status, assigned support person and linked GitHub issues or pull requests, along with a conversation.
- **Conversation**: replies are written in Markdown, with code blocks, and can include images and files. You can upload them with the toolbar, paste them, or drop them in. The support team can also add internal notes that the requester never sees. Each change to a ticket is recorded in its conversation, visible to the support team only.
- **ATM Assist** is the support bot. It posts a welcome reply on each new request with knowledge base articles that match it. Agents can also ask it for an internal triage note, which flags a missing version, steps or error message, a high-severity ticket with nobody assigned, a missing GitHub link, or a credential pasted into the conversation. It uses rules, not an AI model, and never changes a ticket's fields.

## Roles

| Role | Can |
| --- | --- |
| `customer` | Submit requests, see and reply to their own tickets, and update the version and GitHub links on them. |
| `agent`, `admin` | See every ticket, change any property, assign tickets, reply, add internal notes, and ask ATM Assist. |
| `bot` | Used by ATM Assist only. |

A requester's reply reopens a ticket that is pending or solved. An agent's public reply to an unassigned ticket assigns it to them. Agents choose the status their reply is submitted as.

Manage users with the CLI:

```sh
docker compose exec app npm run users
docker compose exec app npm run users -- sam@example.com --role agent --name "Sam Support"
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

The server validates both at startup and refuses to start if they're malformed. Restart the app after changing them. To change them without rebuilding the image, mount a directory with the same layout and set `DATA_DIR` to its path.

## Attachments

Signed-in users can attach PNG, JPEG, GIF and WebP images, and text, log, CSV, JSON, YAML, PDF, ZIP and gzip files, up to 5 MB each. Files are stored in PostgreSQL and only served to people who can see the ticket. Attachments on internal notes are only served to the support team. SVG and HTML are refused, and every file is served with a sandboxing Content Security Policy. Uploads that are never used in a message are deleted the next time the app starts, once they're a day old.

Message text is rendered from Markdown and sanitized in the browser. Images in messages must be attachments from this portal.

## Accounts

Authentication isn't implemented yet. Until it is, nobody can sign in, the ticket pages ask the user to sign in, and anyone can still submit a request without an account.

To add authentication, change `server/auth.js`: resolve the user from the request in `currentUser()` and set `signInAvailable` to `true`. Then implement the `POST` and `DELETE` handlers for `/api/session` in `server/index.js`. The pages and other endpoints depend only on that interface.

A ticket belongs to a user when they raised it while signed in. Requests sent before the user had an account, or logged by an agent on their behalf, are matched by contact email, so the identity provider must verify email addresses.

### Develop signed-in features

Set `DEV_USER_EMAIL` in `.env` to treat every request as that user, and `DEV_USER_ROLE` to `customer`, `agent` or `admin` (default `admin`). The account menu then lists every user under **Development: view as**, so you can switch between the customer and agent sides of a conversation. Use this only on your own machine: anyone who can reach the server can act as any user.

## Run with Docker Compose

Requires Docker with Compose. On a fresh checkout, generate a local database password and start the stack.

```sh
(umask 077 && printf 'POSTGRES_PASSWORD=%s\n' "$(openssl rand -hex 24)" > .env)
docker compose up --build -d --wait
```

Open [http://localhost:3000](http://localhost:3000). Use `SUPPORT_PORT` in `.env` to set a different host port. PostgreSQL runs on Compose's internal network and keeps its data in the named `postgres-data` volume. `docker compose down` stops the stack and preserves tickets. The app updates the database schema when it starts. Existing tickets are numbered from 1001, and the earlier `in_progress` and `resolved` statuses become `open` and `solved`.

For a remotely hosted portal, put the app behind an HTTPS reverse proxy. The browser uses a secure context to generate request references. Keep the default loopback binding for a proxy running on the same host.

## Review tickets from the command line

```sh
docker compose exec app npm run issues
docker compose exec app npm run issues -- <reference>
docker compose exec app npm run issues -- <reference> --status pending
```

A status is one of `new`, `open`, `pending`, `on_hold`, `solved`, or `closed`. Changing a status here doesn't add an entry to the ticket's conversation; use the web app for that.

## Frontend development

With Compose running and Node.js 24 installed, use `npm ci` and `npm run dev`. Vite proxies API calls to the running app at port 3000. Run `npm run build` to check the production frontend build.
