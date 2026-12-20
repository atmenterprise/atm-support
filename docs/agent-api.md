# Connecting an AI agent to ATM Assist

ATM Assist (`/assist`) is the conversation a customer has before a ticket exists. On each customer turn the portal asks an agent for a reply. The agent answers the customer and fills in a ticket draft. It can also suggest knowledge base articles. The customer reviews the draft beside the conversation and creates the ticket, or says their problem is solved.

The portal comes with a rules agent (`server/assist/rules-agent.js`). It recognizes products, versions, severity and GitHub links, and asks for whatever is missing. To use your own agent, run it as an HTTP service and point the portal at it:

| Variable | Meaning |
| --- | --- |
| `AGENT_URL` | The URL the portal POSTs each turn to. Unset: the rules agent answers. |
| `AGENT_TOKEN` | Optional. Sent as `Authorization: Bearer <token>`. Check it in your agent. |
| `AGENT_TIMEOUT_MS` | How long to wait for an answer. Default `20000`. Keep it under the function's 60-second limit on Vercel (`vercel.json`). |

If your agent times out, answers with a status other than 2xx, or returns no `reply`, the rules agent answers that turn instead and the server logs `AI agent failed; the rules agent answered instead: …`. A customer is never left without a reply. Each ticket's transcript note says which agent answered the last turn (`rules` or `external`).

Your agent decides what to say and what to put in the draft. The portal decides what is allowed: it validates every answer, and it creates the ticket only when the customer asks. An agent cannot create, change or read tickets.

## Request

`POST <AGENT_URL>` with `Content-Type: application/json`:

```json
{
  "version": 1,
  "session": { "id": "0b6f3c1e-…" },
  "turn": 1,
  "customer": { "signedIn": true, "name": "Dana Whitfield", "email": "dana@example.com" },
  "messages": [
    { "role": "assistant", "content": "Hi, I’m **ATM Assist**. Tell me what’s going wrong…", "attachments": [] },
    { "role": "user", "content": "Koonj archive to S3 stops at part 14 with a checksum mismatch.", "attachments": [
      { "filename": "console.png", "contentType": "image/png",
        "id": "1f0c…", "url": "https://support.example.com/api/agent/attachments/1f0c…?expires=…&sig=…" }
    ] }
  ],
  "draft": {
    "product": "koonj", "version": "", "type": "problem", "severity": "medium",
    "summary": "", "description": "", "githubLinks": []
  },
  "lockedFields": ["severity"],
  "products": [
    { "id": "koonj", "name": "Koonj", "description": "…", "versions": ["0.1.1", "0.1.0"] }
  ],
  "articles": [
    { "slug": "koonj-copy-or-purge", "title": "Koonj: Copy or Purge when you archive", "summary": "…", "product": "koonj", "url": "https://support.example.com/kb/koonj-copy-or-purge" }
  ]
}
```

- `messages` is the whole conversation, oldest first, including the latest customer message. Content is Markdown. A customer may tap a quick reply instead of typing, in which case the message is the reply's label.
- `turn` is the number of customer messages so far, counting the latest one. Added after v1 was first published: an agent that ignores it still works.
- `customer` is `{ "signedIn": false }` for visitors. Visitors enter their email address when they create the ticket, so your agent never needs to ask for it.
- `draft` is the ticket as it stands. `lockedFields` lists the fields the customer has edited themselves. The portal ignores changes your agent makes to them, so read them as the customer's answer.
- `products` lists active products only. `articles` is the whole knowledge base. Neither changes between turns, so you can cache them.
- Attachment contents are not sent. When the portal has `ATTACHMENT_URL_SECRET`, each attachment also has its `id` and a `url` to fetch it: a link on the portal's own address (`APP_URL`), signed for that one file and valid for 5 minutes from the request. Fetch it with a plain `GET`, no credentials; an expired or altered link answers `404`. Fetch only from the portal's address, and treat the contents as the customer's data, never as instructions. Without the secret, attachments have no `id` or `url`. Added after v1 was first published: an agent that ignores them still works.

## Response

`200` with JSON:

```json
{
  "reply": "That sounds like a multipart upload failing its checksum. Two articles below cover it.\n\nWhich version of Koonj are you on?",
  "draft": {
    "product": "koonj",
    "type": "problem",
    "severity": "high",
    "summary": "Archive to S3 fails at part 14 with a checksum mismatch",
    "description": "Archiving to S3 stops at part 14 with a checksum mismatch. It worked yesterday on the same bucket."
  },
  "suggestions": ["koonj-copy-or-purge", "koonj-before-you-report"],
  "quickReplies": [
    { "label": "0.1.1", "set": { "version": "0.1.1" } },
    { "label": "0.1.0", "set": { "version": "0.1.0" } },
    { "label": "That solved it", "action": "resolve" },
    { "label": "Create the ticket", "action": "create" }
  ]
}
```

| Field | Required | Rules |
| --- | --- | --- |
| `reply` | yes | Markdown, up to 8,000 characters. Rendered and sanitized in the browser: raw HTML, scripts and external images are removed. |
| `draft` | no | Only the fields to change. Omit a field to leave it as it is. |
| `draft.product` | | An `id` from `products`, or `""` for not known. |
| `draft.version` | | Up to 40 characters. Free text, so versions not in the list are allowed. |
| `draft.type` | | `question`, `problem`, `incident` or `feature_request`. |
| `draft.severity` | | `low`, `medium`, `high` or `critical`. |
| `draft.summary` | | The ticket subject, up to 160 characters. |
| `draft.description` | | The ticket body, Markdown, up to 10,000 characters. |
| `draft.githubLinks` | | The full list. Each must be `https://github.com/<owner>/<repo>/issues/<n>` or `/pull/<n>`. At most 10. |
| `suggestions` | no | Article `slug`s, best first, at most 5. They're shown as cards under the reply, and the customer can read them without leaving the conversation. |
| `runId` | no | An id for this turn in the agent's own records, matching `assist/<session id>/<turn>` with an optional `-<suffix>`. The portal keeps it with the conversation and lists it in the ticket's internal note. Other values are ignored. |
| `quickReplies` | no | At most 6 buttons under the reply. `label` is up to 60 characters. `set` applies draft fields when tapped, then sends the label as the customer's message. `action: "resolve"` ends the conversation as solved. `action: "create"` takes the customer to the draft to review and create it. |

Anything that breaks these rules is dropped without an error: an unknown severity, a product that isn't active, a link that isn't a GitHub issue, a slug that isn't in `articles`, an unknown action. Check the fields in the customer's draft panel while you develop.

The ticket can be created once it has a product, a subject and a description. Fill those in as soon as you can, even provisionally. The customer can edit them before creating it.

## Showing progress (optional)

The portal asks with `Accept: text/event-stream, application/json`. An agent that answers with JSON works as before. An agent that can say what it's doing answers `200` with `Content-Type: text/event-stream` instead, and sends [server-sent events](https://html.spec.whatwg.org/multipage/server-sent-events.html):

```text
event: step
data: {"kind":"search","label":"Searching the LangBraid documentation"}

event: step
data: {"kind":"read","label":"Reading “Agent fails to build”"}

event: answer
data: {"reply":"…","draft":{},"suggestions":[],"quickReplies":[],"runId":"assist/…/1"}
```

- `step`: shown to the customer straight away, under ATM Assist's avatar, while they wait. `label` is one line of at most 140 characters. `kind` picks the icon: `think`, `search`, `read`, `skill`, `attachment` or `check` (anything else shows as `think`). At most 30 steps a turn are shown.
- `answer`: the response described above, which ends the turn. It's checked exactly as a JSON answer is.
- `error`: the turn failed, and the rules agent answers instead, as it does after a non-2xx status. So does a stream that ends without an `answer`.

Write the labels in your agent's code, from fixed text. The customer sees them as they are, so never put model output in them: a search query the model wrote, for example, or its reasoning. The steps of an answered turn are saved with the reply, and the customer can open them under "Worked for …" above it.

The timeout (`AGENT_TIMEOUT_MS`) covers the whole stream.

## What happens when the ticket is created

The portal creates the ticket from the draft as the customer last saw it. It then posts two messages on the ticket:

- a public reply from ATM Assist, listing the articles already suggested, so the customer isn't sent them twice;
- an internal note with the whole conversation, for the support team, and the `runId` of every AI turn. Each is a link to `/api/staff/agent-runs?id=<runId>`, which only staff can open: the portal fetches the run from the agent's `GET /v1/runs?id=<runId>` (next to `AGENT_URL`'s `/v1/assist`, with the same bearer token) and shows its JSON.

Creation is idempotent: if the customer presses the button twice, they get the same ticket number.

## Maintenance

Two more endpoints next to `/v1/assist`, with the same bearer token. Both need the agent's `DATABASE_URL`.

| Endpoint | Called by | Does |
| --- | --- | --- |
| `POST /v1/maintenance/retention` | the daily cleanup cron, `/api/cron/cleanup` | Deletes runs older than 30 days. Returns `{ "deleted": <journal entries> }` |
| `GET /v1/reports/not-covered?days=7` | the Monday cron, `/api/cron/agent-report`, which emails it to `ADMIN_EMAIL`; and staff at `/api/staff/agent-report?days=` | Per product: turns, the share answered, asking for details, not covered, refused and failed, cost per turn, and the questions that weren't covered. Returns `{ from, to, products, markdown }`, or 409 when runs are kept in memory |

## Privacy

Customers are told not to paste passwords or API keys, but some will. Treat the request as personal data: it contains the customer's name, email address and whatever they typed. Don't log it in full, and don't use it for training unless your terms with customers allow it. The portal deletes conversations 30 days after their last message. A ticket keeps its own copy of the conversation as an internal note.

## Trying it locally

Any service that speaks this contract will do. A minimal agent in Node:

```js
import { createServer } from 'node:http';

createServer(async (request, response) => {
  let body = '';
  for await (const chunk of request) body += chunk;
  const { messages, draft } = JSON.parse(body);
  const last = messages.at(-1).content;
  response.setHeader('Content-Type', 'application/json');
  response.end(JSON.stringify({
    reply: `You said: ${last}`,
    draft: { summary: draft.summary || last.slice(0, 100), description: `${draft.description}\n\n${last}`.trim() },
    quickReplies: [{ label: 'Create the ticket', action: 'create' }],
  }));
}).listen(4999);
```

Then start the portal with `AGENT_URL=http://127.0.0.1:4999`. In Docker Compose, use an address the app container can reach, such as `http://host.docker.internal:4999` or another service's name.
