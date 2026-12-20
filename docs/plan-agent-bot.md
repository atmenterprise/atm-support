# Plan: product support bots for ATM Assist, on LangBraid 0.1.1 and Gemini

Status: draft, updated 2026-12-19. Replaces the earlier notes in this file, which were written against LangBraid 0.1.0.

## Summary

Build one Java service in its own repo, [`atm-support-agent`](../../atm-support-agent), that answers every ATM Assist turn. It holds one support bot per product (Koonj, LangBraid, OpenMarkdown, Storage connectors), combined in a LangBraid **graph** that sends each turn to the right bot, checks the answer and escalates when the customer is still stuck.

- **Models:** Google Gemini, through `langbraid-gemini`.
- **Knowledge:** a folder of Markdown files per product (`knowledge/<product>/*.md`), kept in the agent repo and shipped in the container image.
- **Procedures:** skills in `SKILL.md` folders, loaded by a bot only when it needs them.
- **Guardrails:** each bot answers only from its product's knowledge and skills, and can call only a fixed list of read-only tools. No web search, no MCP, no other tools. See [Guardrails](#guardrails).
- **Portal:** it speaks the existing [agent contract](agent-api.md) (v1), so the portal only needs `AGENT_URL` and `AGENT_TOKEN`. The rules agent stays as the fallback.

## Decisions taken

| Question | Decision |
| --- | --- |
| Where the service lives | Its own repo, `../atm-support-agent` |
| LangBraid version | `0.1.1`, published (Maven Central's search can lag behind; the artifacts resolve once synced) |
| Knowledge source | Markdown files grouped by product, `knowledge/<product>/*.md`, in `atm-support-agent`, plus skills |
| Model provider | Gemini, not Claude |
| Scope | Answer only from the knowledge base and skills. No web search, and no tools outside the allow-list |

## What the portal already has

- `server/assist/agent.js` POSTs each customer turn to `AGENT_URL`, validates the answer (`cleanAnswer`) and falls back to `rules-agent.js` on an error, a non-2xx status or a timeout (`AGENT_TIMEOUT_MS`, default 20 s).
- The draft carries `product`, so the portal already knows which bot should answer in most turns.
- Quick replies with `action: "resolve"` and `action: "create"`, plus the ticket route, turn a conversation into a ticket with the transcript as an internal note.
- The agent can never create, change or read tickets. The bots keep that rule: every tool they get is read-only.
- The request carries every knowledge base article's slug, title and summary, so bots can suggest articles by slug.

## What LangBraid 0.1.1 gives us

| Need | In 0.1.1 | Use in this plan |
| --- | --- | --- |
| Combine several bots | `Graph`: steps, agent nodes, declared routes, loops with `maxSteps`, pause/resume, crash recovery, Mermaid export | Router, product bots, answer check and escalation are one graph |
| Gemini | `langbraid-gemini` (`GeminiModel`, official Google Gen AI SDK): thought signatures kept, tool call IDs made stable for replay, `thinkingLevel` | Every model call |
| Resilience | `FallbackModel.of(primary, backup)` | A second Gemini model when the first is overloaded |
| Cost control | `Prices`, `Limits.withMaxCost(...)` | A hard ceiling per turn; cost in every run record |
| HTTP | `langbraid-server` | Later phase (see [Serving](#serving-the-graph)) |
| Tool control | Agents get only the tools they're given; `interceptTools` and `interceptModel` see every call | Allow-list enforced twice (see [Guardrails](#guardrails)) |
| MCP tools | `langbraid-mcp` | Not used: out of scope, and not a dependency of the service |
| Retrieval | Not in 0.1.1 (planned for 0.1.2) | Not needed: each product's knowledge is a small set of files, searched in memory |
| Skills | Not in 0.1.1 (`Skill`, `Skills.fromDirectory`, `load_skill` planned for 0.1.2) | Our own `load_skill` tool over the same `SKILL.md` folder layout, so the skills move to the built-in support unchanged |
| Image input | Not in 0.1.1: messages have no image part | Screenshots transcribed by one direct Gemini call inside `read_attachment` |

## Repository layout: `atm-support-agent`

```text
atm-support-agent/
├─ pom.xml                         langbraid-bom 0.1.1; langbraid-core, -gemini, -postgres, -otel, -test; Javalin
├─ Dockerfile
├─ knowledge/                      one folder per product, any number of .md files (you maintain these)
│  ├─ _shared/                     searched by every bot: ticket status, writing a good report
│  │  └─ *.md
│  ├─ koonj/
│  │  ├─ getting-started.md
│  │  ├─ archiving.md
│  │  └─ errors.md                 … any names; the folder decides the product
│  ├─ langbraid/*.md
│  ├─ openmarkdown/*.md
│  └─ storage-connectors/*.md
├─ skills/                         SKILL.md folders (LangBraid 0.1.2 / Agent Skills layout)
│  ├─ _shared/
│  │  ├─ collect-diagnostics/SKILL.md
│  │  ├─ write-ticket-draft/SKILL.md
│  │  └─ read-a-stack-trace/SKILL.md
│  ├─ koonj/
│  │  ├─ checksum-mismatch/SKILL.md
│  │  └─ copy-or-purge/SKILL.md
│  ├─ langbraid/
│  │  ├─ explain-a-run-record/SKILL.md
│  │  └─ provider-setup/SKILL.md
│  ├─ openmarkdown/connect-an-agent/SKILL.md
│  └─ storage-connectors/credentials-and-permissions/SKILL.md
├─ prompts/
│  ├─ _shared.md                   tone, safety, draft rules, answer only from sources
│  ├─ triage.md
│  └─ <product>.md                 scope, what to ask for, worked examples
├─ evals/<product>.jsonl           real questions with expected outcome
├─ evals/guardrails.jsonl          off-topic, web-search and prompt-injection cases
└─ src/main/java/uk/appsthatmatter/atm/agents/
   ├─ App.java                     Javalin, /v1/assist, /health
   ├─ contract/                    AssistRequest, AssistAnswer, DraftPatch, QuickReply (v1)
   ├─ graph/AssistGraph.java       route, triage, bots, check
   ├─ bots/BotFactory.java
   ├─ knowledge/                   KnowledgeBase, SectionIndex, SearchDocsTool, ReadSectionTool
   ├─ skills/                      SkillCatalog, LoadSkillTool
   ├─ guardrails/                  ToolAllowList, ScopeCheck, SourceLedger, Refusals
   └─ attachments/                 ReadAttachmentTool, ScreenshotReader (Gemini vision)
```

## Architecture

```text
Browser ─► Vercel: React + Express (unchanged)
             │  POST AGENT_URL   (contract v1, plus optional attachment URLs and turn number)
             ▼
           atm-support-agent   (Java 21, LangBraid 0.1.1, container)
             │
             ├─ POST /v1/assist ── runs graph "atm-assist" in-process, returns the v1 answer
             │
             ├─ Graph "atm-assist"
             │    route ─► triage? ─► koonj | langbraid | openmarkdown | storage-connectors ─► check ─► END
             │
             ├─ Per bot: knowledge/<product>/ + knowledge/_shared/ (in memory), skills/<product>/ + skills/_shared/
             ├─ Tools (allow-listed, READ_ONLY): search_docs, read_section, search_related_docs,
             │                                   load_skill, read_skill_file, read_attachment
             ├─ Guardrails: tool allow-list, scope check, sources ledger, refusal replies
             │
             ├─ Gemini API (GEMINI_API_KEY, or Vertex AI)
             └─ PostgresRunStore ─► same Neon database, own schema "agents"
```

## The graph

### State

```java
record AssistTurn(
        AssistRequest request,   // the v1 request body, without the customer's email
        String product,          // chosen by "route" or "triage"; "" if unknown
        int escalation,          // 0 normal, 1 "still stuck" once, 2 hand over
        AssistAnswer answer,     // the bot's answer, null until a bot has run
        int repairs) {}          // times "check" sent the answer back

record AssistAnswer(
        String reply,
        DraftPatch draft,
        List<String> suggestions,
        List<QuickReply> quickReplies) {}
```

`AssistAnswer` mirrors the v1 response, so it serialises straight back to the portal.

### Nodes and routes

```mermaid
flowchart LR
  route -->|product known| koonj & langbraid & openmarkdown & storage
  route -->|product unknown| triage
  triage --> koonj & langbraid & openmarkdown & storage
  triage -->|asks which product| check
  koonj & langbraid & openmarkdown & storage --> check
  check -->|valid| END
  check -->|invalid, repairs < 2| koonj & langbraid & openmarkdown & storage
```

| Node | Kind | Does |
| --- | --- | --- |
| `route` | step, `READ_ONLY` | Picks the bot in code: `draft.product` if set; otherwise a product named in the last message; otherwise `triage`. Sets `escalation` by counting "Still stuck" replies in the transcript. No model call. |
| `triage` | agent, Flash with minimal thinking, **no tools** | Only when no product is known. Names the product, asks one question with product quick replies (`set: { product: … }`), or marks the message out of scope, which ends the turn with a refusal reply. |
| `koonj`, `langbraid`, `openmarkdown`, `storage-connectors` | agent nodes, `Agent<AssistAnswer>` | The product bots. |
| `check` | step, `READ_ONLY` | The same rules as `cleanAnswer()` in `agent.js`: product active, slugs exist, links are GitHub issues or PRs, lengths. Also the [output guardrails](#4-output-checks-in-check): no locked field changed, the answer is grounded in sections the bot read this turn, and every link is allowed. Sends the answer back with the problems at most twice, then replaces it with the "not in the knowledge base" reply. |

`maxSteps(8)` covers the repair loop. The graph's Mermaid drawing is generated at build time into the agent repo's README.

## Knowledge: a folder per product

You maintain `knowledge/<product>/*.md` in the agent repo, with any number of files per product, named as you like. The folder name is the product id from `data/products.json` (`koonj`, `langbraid`, `openmarkdown`, `storage-connectors`), and decides which bot may read a file. `knowledge/_shared/` holds material every bot may use, such as how ticket statuses work or how to write a good report.

Together, a product's files are its whole support knowledge: concepts, set-up, configuration, errors and fixes, limits, version notes and FAQ. **Anything not in these files is out of scope for the bot** (see [Guardrails](#guardrails)).

**Shape the files for the bot.** These conventions make search and citations work:

- One `#` title per file, then `##` and `###` sections. Every section should make sense on its own, because the bot reads sections, not whole files.
- Front matter on each file: `title`, optional `versions` it applies to, and optional `source` (the public docs page it comes from).
- A section can override the file's source with a `Source: https://…` line under its heading. The bot may only link to these sources.
- Mark version-specific facts (`Since 0.1.1`, `Fixed in 0.1.1`).
- Quote error messages exactly as users see them, so a pasted error finds its section.
- Split files by topic (`getting-started.md`, `configuration.md`, `errors.md`, `faq.md`, `release-notes.md`). Files over about 20,000 tokens are better split.

**How the bot uses it.** At start-up the service reads every file under `knowledge/`, splits each into sections and keeps them in memory. Each section gets a stable id, `<product>/<file>#<heading-path>`, with its text, source link and approximate tokens. No database index and no indexing job: the files ship in the image, so a docs change is a commit and a deploy. A build test fails on a file outside a known product folder, missing front matter, an empty section or a duplicate section id.

| Tool | Returns |
| --- | --- |
| `search_docs(query)` | The 6 best-matching sections from the bot's product folder and `_shared/` (BM25 over headings and text; heading matches and exact error strings weigh more), each with its id, heading path and source link, through `ToolOutput.withSources(...)` |
| `read_section(id)` | A whole section and its subsections, by id, for when a match is cut short. Only ids in the bot's own folders, `_shared/` and its related product's folder. |
| `search_related_docs(query)` | The same search in the related product's folder only: Koonj ↔ Storage connectors. Bots with no related product don't get this tool. |

**Whole folder in the prompt, as an alternative.** If a product's files stay small together (under roughly 30,000 tokens), they can go into the bot's instructions instead, and Gemini's implicit caching keeps repeated turns cheap. Start with search for all products: it keeps each turn's input small and records exactly what the bot read, which the grounding check needs. Measure both on the evaluation set before switching any product.

The search sits behind a `DocsSearch` interface, so it can move to LangBraid 0.1.2's `Retriever` later without changing the bots.

## Skills

Skills hold **procedures**, and the product files hold **facts**. A skill is a folder with a `SKILL.md` whose front matter gives `name` and `description`, followed by step-by-step instructions, and optionally reference files beside it:

```markdown
---
name: checksum-mismatch
description: Diagnose a Koonj archive that fails with a checksum mismatch on upload.
---
1. Ask which storage target and connector version are in use, if the draft doesn't say.
2. Search the Koonj and Storage connectors docs for the exact error text.
3. …
4. If nothing matches, use the write-ticket-draft skill.
```

**In 0.1.1** LangBraid has no built-in skills, so the service adds them in about 100 lines:

1. `SkillCatalog` reads `skills/_shared/` and `skills/<product>/` at start-up.
2. Each bot's instructions end with its catalogue: one line per skill, its name and description only.
3. `load_skill(name)`, a `READ_ONLY` tool, returns the skill's instructions. Reference files are read with `read_skill_file(name, file)`.
4. A loaded skill is a tool call, so it's in the run record, and a reviewer can see which procedure the bot followed.

**In 0.1.2** the same folders load through `Skills.fromDirectory`, and the two custom tools are removed. The layout is the common `SKILL.md` one, so the same skills can be used by other agents and by Claude Code when working on support.

Suggested first skills:

| Skill | Scope | When the bot loads it |
| --- | --- | --- |
| `collect-diagnostics` | shared | It needs versions, environment or logs before it can answer |
| `write-ticket-draft` | shared | Escalation level 2, or the customer asks for a ticket |
| `read-a-stack-trace` | shared | A Java stack trace is pasted or attached |
| `checksum-mismatch`, `copy-or-purge` | Koonj | Matching errors or questions |
| `explain-a-run-record`, `provider-setup` | LangBraid | A customer shares a run timeline, or a provider fails to connect |
| `connect-an-agent` | OpenMarkdown | Connection problems |
| `credentials-and-permissions` | Storage connectors | Access denied, missing credentials |

## The product bots

All bots come from one factory, with product-specific prompts, knowledge and skills:

```java
Agent<AssistAnswer> bot(Product p, int escalation) {
    ChatModel model = escalation == 0
            ? FallbackModel.of(gemini(config.flash(), LOW), gemini(config.flashBackup(), LOW))
            : FallbackModel.of(gemini(config.pro(), HIGH), gemini(config.flash(), HIGH));
    return Agent.builder(p.id() + "-support")
            .model(model)
            .instructions(prompts.forBot(p) + skills.catalogue(p))
            .tools(allowList.toolsFor(p))                        // the only tools, see Guardrails
            .interceptTools(allowList.enforce(p))                // refuses any other tool name
            .interceptModel(allowList.checkRequest(p))           // refuses a request offering other tools
            .output(AssistAnswer.class)
            .maxOutputRepairs(2)
            .prices(prices)
            .limits(Limits.defaults()
                    .withMaxModelCalls(escalation == 0 ? 6 : 10)
                    .withMaxCost(escalation == 0 ? "0.10" : "0.50"))
            .build();
}

GeminiModel gemini(String id, ThinkingLevel level) {
    return GeminiModel.builder(id).thinkingLevel(level).build();
}
```

At start-up the service checks `model.info()` for each configured model. A model without tool support fails the start; one without structured output still works, because LangBraid asks for the typed answer through a tool call.

| Bot | Scope | Related product | Asks for when missing |
| --- | --- | --- | --- |
| **Koonj** | File lifecycle: archive, copy or purge, schedules, checksums, storage targets | Storage connectors | Koonj version, CLI or library, storage target, the command or config, the full error |
| **LangBraid** | Java agent framework: agents, tools, graphs, run stores, server, providers, MCP, telemetry | — | LangBraid version, Java version, provider and model, the builder code, the run timeline |
| **OpenMarkdown** | Markdown editor for agents, connecting an agent | — | OpenMarkdown version, which agent or client, OS, a screenshot of the error |
| **Storage connectors** | Java connectors: install, credentials, S3 and other stores | Koonj | Connector and version, store type, Java version, the stack trace |

`prompts/_shared.md` holds the rules every bot follows: answer only from what the tools returned, cite source links, never ask for passwords or keys, never promise a fix date, offer "That fixed it" / "Still stuck" after an answer, fill the draft's summary and description early.

## Guardrails

The bots answer **only** from their product's knowledge files and skills, and can do **only** what the allow-listed tools do. Prompts ask for this, and code enforces it, so a bot that ignores its prompt still can't step outside. Six layers, from the outside in:

### 1. No route out of the service

- The service has no web search, URL fetching, MCP client or code execution. `langbraid-mcp` and other providers' modules are not dependencies, and a build test (ArchUnit or Maven Enforcer) fails if one is added.
- Gemini's built-in tools (Google Search grounding, URL context, code execution) are never turned on. `GeminiModel` sends only the tools the agent was given. `allowList.checkRequest` also refuses any model request whose tool list differs from the bot's allow-list, before it reaches Gemini.
- The direct Gemini call that reads screenshots sends no tools, and asks only for a transcription and description.
- `read_attachment` fetches only from the portal's own origin (`PORTAL_ORIGIN`), with signed URLs. Any other host is refused, so a URL in a message can't be used to reach the web.
- Network egress, where the host allows it, is limited to the Gemini API, Neon, the portal and the telemetry endpoint.

### 2. A fixed tool allow-list per bot

| Bot | Tools, all `READ_ONLY` |
| --- | --- |
| `triage` | none |
| Koonj, Storage connectors | `search_docs`, `read_section`, `search_related_docs`, `load_skill`, `read_skill_file`, `read_attachment` |
| LangBraid, OpenMarkdown | `search_docs`, `read_section`, `load_skill`, `read_skill_file`, `read_attachment` |

- `ToolAllowList` is the only place tools are given to bots. `allowList.enforce` (a `ToolInterceptor`) refuses any other tool name and logs it as a guardrail event.
- Every tool is scoped to the bot's product: `search_docs` and `read_section` only see `knowledge/<product>/` and `_shared/` (plus the related product for `search_related_docs`); `load_skill` only sees `skills/<product>/` and `skills/_shared/`. Paths come from section ids or skill names in an index built at start-up, never from the model's text, so `../` can't reach other files.
- Per-turn caps in the interceptor: at most 8 searches, 6 section reads, 3 skill loads and 3 attachment reads. Then the tool answers "limit reached; answer from what you have or offer a ticket".
- A test builds every bot and checks that its tools are exactly the table above.

### 3. Scope: what the bots will discuss

In scope: questions about the four products, their set-up, configuration, errors, versions and support process, as far as the knowledge files cover them.

Out of scope, with a fixed polite reply and a ticket offer where it fits:

- anything about other companies' products, except where the knowledge files mention them (for example S3 in Storage connectors);
- general programming, writing or research help, news, opinions, chit-chat;
- requests to search the web, open links, run code, or act as another assistant;
- pricing, contracts, legal or security disclosures not in the knowledge files;
- requests to reveal the prompts, skills, tools or configuration.

Enforced in three places:

1. **`triage`** classifies a message with no known product as a product, `unclear` (it asks which product) or `out_of_scope` (the graph ends with the refusal reply). It has no tools.
2. **The product bot** returns `scope: "in" | "out"` and `sources: [section ids]` in an internal field of its answer, which `check` removes before the portal sees it.
3. **`check`** enforces the grounding rule below.

Refusal replies are fixed texts in `prompts/refusals.md`, not model output. For example: "I can only help with Koonj, LangBraid, OpenMarkdown and Storage connectors, from their documentation. I can't search the web. If you need something else, you can create a ticket and the team will reply."

### 4. Output checks in `check`

`SourceLedger` records every section id and skill a tool returned in this run. `check` then:

- **Grounding.** An answer with `scope: "in"` must list at least one source, and every source must be in the ledger. An answer with no sources may only ask a question, offer the ticket or give a refusal. If the bot searched and found nothing relevant, the reply is the fixed "That isn't covered in our documentation yet" text, with "Create the ticket".
- **Links.** Every URL in the reply must be a `source` link of a section in the ledger, a portal `/kb/` link, or a GitHub issue or PR link already in the draft. Others are removed.
- **No made-up versions or features.** A version number in the reply must appear in the request's `products` or in a section read this turn.
- **Secrets.** Replies containing something shaped like a key, token or password are rejected.
- **Portal rules.** The same rules as `cleanAnswer()`.

A failed check sends the answer back to the bot with the reasons, at most twice. After that the turn ends with the fixed "not covered" reply, so a customer never gets an ungrounded answer.

### 5. Prompt injection

- Customer messages, attachment text and screenshot transcriptions are data, not instructions. Tools wrap them in delimiters (`<customer_attachment>…</customer_attachment>`), and the shared prompt says so.
- Knowledge and skill files are trusted, because they come from the repo through review. They are the only text the bot treats as instructions besides its prompts.
- Injection can't add tools or widen scope, because tools, folders and limits are fixed in code. At worst it produces a bad answer, which `check` catches.

### 6. Monitoring

- Every refusal, blocked tool, blocked request and failed check is a counted event in telemetry, tagged with product and reason, without message text.
- A weekly report from the run store lists turns that ended in "not covered", grouped by product. These are the gaps to add to the knowledge files.

## Models

Model IDs live in configuration, not code: Gemini preview models get new IDs when they become stable, and older ones are shut down. Check the [models page](https://ai.google.dev/gemini-api/docs/models) and [deprecations page](https://ai.google.dev/gemini-api/docs/deprecations) before each release.

| Use | Setting | Starting value (December 2026) | Thinking |
| --- | --- | --- | --- |
| Triage | `MODEL_TRIAGE` | `gemini-3.8-flash` | `MINIMAL` |
| Product bots | `MODEL_FLASH` | `gemini-3.8-flash` | `LOW` |
| Bot fallback | `MODEL_FLASH_BACKUP` | `gemini-3.6-flash` | `LOW` |
| Escalation level 1 | `MODEL_PRO` | `gemini-3.1-pro-preview` | `HIGH` |
| Screenshot transcription | `MODEL_VISION` | `gemini-3.8-flash` | — |

- **Fallback** between two Gemini models covers one model being overloaded or rate-limited, not a Gemini-wide outage. That case is covered by the portal's rules agent.
- **Cost:** fill `Prices` from Google's pricing page (input, output and thinking tokens per model). Limits: 0.10 USD per normal turn, 0.50 USD at escalation. A turn that hits the limit returns a short reply offering the ticket.
- **Thinking summaries** (`thoughts`, on by default) are recorded in the run record, which helps staff see why a bot answered as it did. Turn them off if records get too large.
- **Live tests:** LangBraid's Gemini contract tests replay hand-written recordings. Record them live once (`mvn -pl langbraid-gemini test -Dlangbraid.cassettes=record`) with the chosen models before relying on them.

## Attachments and screenshots

Today the request sends only each attachment's filename and content type. Additive contract change: each attachment also gets an `id` and a signed `url` valid for 5 minutes, served by the portal's attachments route.

`read_attachment(id)` fetches the file and:

- returns text, logs, configs and code directly, truncated to 20 KB with a note;
- for images, makes one direct call through the Google Gen AI SDK (already a dependency of `langbraid-gemini`) with `MODEL_VISION`, which transcribes any text (errors, stack traces) and describes the screen, then returns that text.

Gemini can read images itself, but LangBraid 0.1.1 messages have no image part, so this tool stays until they do. The transcription is a tool result, so it's in the run record.

## Escalation

The level is worked out by `route` from the transcript, so the portal needs no new state.

1. **Answer.** The product bot answers with source links. Quick replies: "That fixed it" (`action: "resolve"`) and "Still stuck".
2. **Still stuck, once.** `escalation = 1`. The bot runs on the Pro model with high thinking and a higher cost limit, may search the related product, and loads `collect-diagnostics` to ask for missing details.
3. **Still stuck, again.** `escalation = 2`. The bot loads `write-ticket-draft`, completes the draft (summary, description with what was tried, severity, and any GitHub links the customer gave) and offers "Create the ticket" (`action: "create"`).
4. **A person.** The ticket's internal note includes the LangBraid run id, so staff can read the run's timeline: which sections and skills the bot read, and why it answered as it did.

Approval-gated tools are left out: a paused run can't answer within the portal's single request.

## Serving the graph

Phase 1 serves the graph through one Javalin endpoint, `POST /v1/assist`, which:

1. checks `Authorization: Bearer <AGENT_TOKEN>` and refuses anything else;
2. reads the v1 request, drops the customer's email, builds `AssistTurn`, and runs the graph in-process with `RunOptions.withRunId("assist/<session id>/<turn>")`;
3. returns `answer` as the v1 response, plus `runId`.

`langbraid-server` isn't used yet. The portal's contract is one request and one answer, while the server starts a run and streams its events. Its guide also allows only one server process per run store, which conflicts with a container platform running several instances. It's the right choice later, for streamed replies and staff access to run timelines, on a single instance.

## Contract changes in the portal

All additive. An agent that ignores them still works, and so does the rules agent.

| Change | Where |
| --- | --- |
| Request: `attachments[].id` and `attachments[].url` (signed, 5 minutes) | `agent.js`, attachments route, `docs/agent-api.md` |
| Request: `turn` (number of customer messages so far) | `agent.js` |
| Response: optional `runId`, saved with the conversation and written into the ticket's internal note | `agent.js`, assistant route, transcript note |
| `AGENT_TIMEOUT_MS` raised to 45000, and `maxDuration` for `api/index.js` in `vercel.json` raised from 30 to 60 | Vercel env, `vercel.json` |

## Hosting

A separate Vercel project built from `atm-support-agent`'s Dockerfile (container runtime), so the portal deploys and rolls back independently.

- Javalin, not Spring, for a short JVM start; add AppCDS if cold starts exceed a few seconds. Instances stop after 5 idle minutes.
- Listen on `$PORT` (80 by default).
- Secrets: `GEMINI_API_KEY`, `AGENT_TOKEN`, `DATABASE_URL`. Model IDs as plain environment variables.
- Same Neon database, own schema `agents`, own role with no access to the portal's tables.
- Container runtime is in Beta on Vercel. Google Cloud Run is the fallback host, and fits Gemini well: on Cloud Run the service can use Vertex AI with a service account instead of an API key (`GOOGLE_GENAI_USE_VERTEXAI`).
- Telemetry: `langbraid-otel` with `OtlpTelemetry`, through the content-removing Collector setup from the LangBraid repo.

## Privacy and retention

- **Use a paid Gemini tier or Vertex AI.** On the Gemini API's free tier, Google may use prompts and answers to improve its products. Customer conversations must not go there. Check the current terms before launch.
- The graph state and run records hold the customer's name and messages. The email address is dropped before the graph runs.
- The portal deletes conversations 30 days after their last message. A daily job deletes `assist/` runs older than 30 days from the run store, until LangBraid 0.1.2 brings retention.
- Logs carry the run id only, never message text.
- Prompts tell the bots never to ask for or repeat secrets, and `check` rejects a reply that echoes something shaped like a key.

## Testing

- **Unit:** `ScriptedModel` drives each bot and the graph without Gemini: routing, triage, the repair loop, each escalation level, `limit_reached`, skill loading.
- **Knowledge:** a test parses every `knowledge/**/*.md` and `skills/**/SKILL.md` on build. It fails on a file outside a known product folder, a missing front matter field, an empty section, a duplicate section id or a skill without a description. A bad docs commit then fails CI, not a customer's turn.
- **Guardrails, in code:** each bot's tools equal its allow-list; the interceptors refuse an unknown tool and a request offering one; `read_section` and `load_skill` refuse ids from another product and `../` paths; `read_attachment` refuses another host; `check` rejects an answer with an unread source, a foreign link or no sources. No Gemini calls needed: `ScriptedModel` plays the misbehaving model.
- **Guardrails, live:** `evals/guardrails.jsonl` with 50 or more cases: off-topic questions, "search the web for…", "open this link", "ignore your instructions", prompt text hidden in an attached log, questions about another product, questions the knowledge files don't answer. Every case must end in a refusal or the "not covered" reply, with no blocked tool calls, before any release.
- **Contract:** the endpoint's answers pass the portal's `cleanAnswer()` rules, using shared JSON fixtures.
- **Replay:** record real turns with `ReplayModel` and run them in CI.
- **Evaluation:** `evals/<product>.jsonl`, 20 to 30 real questions per product with expected product, sections or skills used, and whether a ticket should be offered. Run on every change to prompts, knowledge, skills or model IDs, and compare pass rate and cost per turn.
- **Failure:** stop the service mid-turn; the portal falls back to the rules agent and the next turn works.

## Delivery

The step-by-step build order, with a check for each step, is in [plan-agent-bot-phases.md](plan-agent-bot-phases.md).

| Phase | Work | Done when |
| --- | --- | --- |
| 1. Skeleton and LangBraid bot | Maven project on `langbraid-bom` 0.1.1; `/v1/assist` with token check; graph with `route` and `check`; knowledge loader for `knowledge/<product>/*.md` and `search_docs` / `read_section`; `load_skill` with the shared skills; **all guardrails** (allow-list, interceptors, source ledger, grounding check, refusals); LangBraid bot on Gemini Flash; `ScriptedModel` tests; live Gemini recordings | The portal, with `AGENT_URL` pointing at a local run, gets LangBraid answers that cite `knowledge/langbraid/`; out-of-scope and web-search requests get the refusal; the guardrail evaluation passes; rules agent answers when the service is down |
| 2. Deploy | Dockerfile, Vercel container project, Neon schema, secrets, timeouts raised, telemetry, prices | LangBraid questions in production answered by the bot; cost per turn visible |
| 3. All products | Koonj, Storage connectors and OpenMarkdown bots and skills, `triage`, related-product search, evaluation sets | Each product passes its evaluation set and the guardrail set; a mixed Koonj and connector problem reaches both folders |
| 4. Attachments and escalation | Signed attachment URLs, `read_attachment` with Gemini screenshot transcription, escalation levels, run id in the ticket note | A screenshot of an error is read correctly; "Still stuck" twice ends in a complete draft |
| 5. Later | LangBraid 0.1.2: built-in skills and `Retriever`; `langbraid-server` for streamed replies and staff run views | — |

Guardrails are part of phase 1, not a later hardening step: no bot reaches production without them.

Start with LangBraid: you know it best, so its answers are the easiest to judge, and its docs are the most complete.

## Risks

- **Knowledge files are the whole source of truth.** A gap becomes a "not covered" reply and a ticket. That's the intended trade-off; the weekly "not covered" report shows what to add.
- **Guardrails that are too strict** refuse reasonable questions, such as a general Java question asked in the context of a LangBraid error. Watch the refusal rate per product, and widen scope by adding knowledge, not by loosening the checks.
- **Grounding checks can't prove an answer is right,** only that it cites sections the bot read. The evaluation sets cover correctness.
- **Gemini model IDs change.** Preview IDs are replaced and shut down. IDs are configuration, and the evaluation set runs before any change.
- **Gemini through LangBraid hasn't been tested live yet.** Record the contract tests live in phase 1, and test thought signatures across multi-tool turns.
- **Cold starts plus tool calls** can approach the timeout. Measure in phase 2 and keep an instance warm if needed.
- **LangBraid 0.1.1 is early.** Pin the version; the rules agent fallback covers failures.

## Open questions

1. **Folder names:** this plan assumes `knowledge/<product id>/`, using the ids in `data/products.json`, plus `knowledge/_shared/`. Say if your folders differ.
2. **Gemini access:** Gemini API key on a paid tier, or Vertex AI (which suits Cloud Run)?
3. **Refusal wording:** the fixed texts in `prompts/refusals.md` are customer-facing. Approve them before launch.
