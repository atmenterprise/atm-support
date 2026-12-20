# Development plan: product support bots, step by step

Status: draft, 2026-12-19. This is the build order for the design in [plan-agent-bot.md](plan-agent-bot.md). The design says *what* to build; this file says *in what order*, and how to know each step is done. It expands that file's [Delivery](plan-agent-bot.md#delivery) table: phases 1 to 5 here are the same phases, split into steps.

Conventions:

- **Repo** says where the work happens: `agent` is `../atm-support-agent`, `portal` is this repo.
- Each step ends with a **Done when** check. Don't start the next step until it passes.
- Every step is one or more small pull requests. Each one keeps CI green.
- Guardrails are built in phase 1, before any bot is reachable from the portal.

## Where we are

Updated 2026-12-20. Phases 1 to 3 are merged into `main` in `atm-support-agent`; phases 4 and 5 are committed on `main` in both repos (not pushed).

| Item | State |
| --- | --- |
| `knowledge/<product>/*.md` | Written for all four products and `_shared/`; loads and passes the build checks |
| LangBraid 0.1.1 | Tagged, **not yet on Maven Central**. Built from the tag locally, in CI and in the Docker image |
| Phase 1 code: 1.1 to 1.25, 1.30, 1.31 | Done |
| Phase 1 review: 1.11, 1.21, 1.23 | Prompts and skills written, waiting for your review |
| Phase 1 live: 1.26 to 1.29, 1.32 | **Not run**: needs a paid Gemini key (0.1) and prices (0.5) |
| Phase 2 code: 2.1, 2.2, 2.3, 2.6 | Done: Dockerfile, PostgreSQL run store with retention, `db/setup.sql`, telemetry, portal `maxDuration` 60. 60 tests, including PostgreSQL through Testcontainers; image built and smoke-tested locally |
| Phase 2 rollout: 2.4, 2.5, 2.7, 2.8 | **Yours**: approve refusals, create the Neon role and the Vercel project, then measure and smoke-test (agent README, "Deploying") |
| Phase 3 code and content: 3.1 to 3.4, 3.6 | Done: prompts, skills and evaluation sets for Koonj (28 cases), Storage connectors (15) and OpenMarkdown (15); triage node with 11 guardrail cases; graph drawing generated into the README. 71 tests |
| Phase 3 step 3.5 | Built: `INLINE_DOCS` and `LiveEvalTest#searchOrInline`. Every product is under 30,000 tokens (Koonj about 17,000), so all four are candidates. **Decision waits for live runs** |
| Phase 3 live: each product's eval, guardrails, deploy | **Not run**: needs the Gemini key and prices. Then turn bots on one at a time in `BOTS` |
| Phase 4 code: 4.1 to 4.6 | Done. Portal: signed 5-minute attachment links (`ATTACHMENT_URL_SECRET`), run ids kept and listed in the ticket note, staff-only `/api/staff/agent-runs`. Agent: `read_attachment` (portal origin only, 20 KB text, screenshot transcription), escalation levels 1 and 2 enforced in code, `GET /v1/runs`, 5 attachment guardrail cases. 82 agent tests, 7 portal tests |
| Phase 4 live: 4.3 transcription, guardrail set, 4.7 | **Not run**: needs the Gemini key, then a deployment with `ATTACHMENT_URL_SECRET` on the portal and `PORTAL_ORIGIN` on the agent |
| Phase 5 code: 5.1 to 5.4 | Done. 5.1: the portal's daily cleanup cron also calls the agent's `POST /v1/maintenance/retention`. 5.2: agent `GET /v1/reports/not-covered`, emailed to `ADMIN_EMAIL` on Mondays (cron `/api/cron/agent-report`) and open to staff at `/api/staff/agent-report`; Gemini failures are counted as errors, not gaps. 5.3: `Replays` and `ReplayTest`, with `LiveEvalTest#recordReplays` to record. 5.4: release checklist in the agent README; live evals compared with `evals/baseline.json`. 88 agent tests, 9 portal tests; retention and the report checked locally against PostgreSQL |
| Phase 5 live: 5.2 first report, 5.3 recordings, 5.4 baseline | **Not run**: need the Gemini key. Record the replays and set the baseline from the first accepted live run |
| Phase 5 later: 5.5, 5.6, 5.7 | **Waiting**: LangBraid 0.1.2 (skills, retriever, retention) and image messages aren't released; `langbraid-server` needs a long-running instance. Listed under "Later" in the agent README |

## Overview

| Phase | Goal | Ends with |
| --- | --- | --- |
| 0. Prerequisites | Answer the open questions, get Gemini access, check the build resolves | Everything needed to write code is in hand |
| 1. LangBraid bot, local | One bot, fully guarded, answering through the real portal on a laptop | The guardrail evaluation passes locally |
| 2. Deploy | The LangBraid bot in production | Production LangBraid turns answered by the bot, cost visible |
| 3. All products | Koonj, Storage connectors, OpenMarkdown and triage | Every product passes its evaluation set |
| 4. Attachments and escalation | Screenshots, logs, "Still stuck" and the run id in tickets | Two "Still stuck" replies end in a complete draft |
| 5. Operations and later | Retention, reports, LangBraid 0.1.2 | Runs on its own; custom code replaced by built-ins |

```mermaid
flowchart LR
  P0[0 Prerequisites] --> P1a[1a Skeleton] --> P1b[1b Knowledge] --> P1c[1c Skills]
  P1b --> P1d[1d Guardrails]
  P1c --> P1e[1e Bot and graph]
  P1d --> P1e --> P1f[1f Portal, local] --> P2[2 Deploy] --> P3[3 All products] --> P4[4 Attachments, escalation] --> P5[5 Operations]
```

---

## Phase 0: Prerequisites

**Goal:** no blocked questions once coding starts.

| # | Step | Repo | Done when |
| --- | --- | --- | --- |
| 0.1 | Answer [open question 2](plan-agent-bot.md#open-questions): Gemini API on a paid tier, or Vertex AI. Create the key or service account. | — | A test call with the chosen access returns a reply, and the account is confirmed as not on the free tier |
| 0.2 | Confirm the knowledge folder names match the product ids in `data/products.json` (open question 1). | agent | `knowledge/` holds exactly `_shared`, `koonj`, `langbraid`, `openmarkdown`, `storage-connectors` (true today) |
| 0.3 | Check that `langbraid-bom` 0.1.1 and its modules (`-core`, `-gemini`, `-postgres`, `-otel`, `-test`) resolve from Maven Central. | agent | A throwaway `mvn dependency:resolve` succeeds |
| 0.4 | Pick the starting model IDs from Google's models and deprecations pages and write them down as environment variables. | agent | `.env.example` lists `MODEL_TRIAGE`, `MODEL_FLASH`, `MODEL_FLASH_BACKUP`, `MODEL_PRO`, `MODEL_VISION` |
| 0.5 | Copy Gemini prices for those models (input, output, thinking tokens). | agent | A `prices` config file with the date it was copied |
| 0.6 | Draft the refusal and "not covered" texts for `prompts/refusals.md` (open question 3). | agent | Texts written; approval can wait until before phase 2 |

---

## Phase 1: The LangBraid bot, end to end on a laptop

**Goal:** the portal, pointed at a local service, gets grounded LangBraid answers, and every guardrail is in place. Split into six milestones, each one mergeable on its own.

### 1a. Project skeleton and contract

| # | Step | Done when |
| --- | --- | --- |
| 1.1 | Maven project: `pom.xml` importing `langbraid-bom` 0.1.1, with `langbraid-core`, `langbraid-gemini`, `langbraid-test`, Javalin and JUnit. Java 21. Package `uk.appsthatmatter.atm.agents`. | `mvn verify` passes on an empty project |
| 1.2 | Build guard: Maven Enforcer (or ArchUnit) bans `langbraid-mcp`, other providers' modules and any HTTP client other than the one `read_attachment` will use. | Adding `langbraid-mcp` to the POM fails the build |
| 1.3 | Contract records in `contract/`: `AssistRequest`, `AssistAnswer`, `DraftPatch`, `QuickReply`, matching [agent-api.md](agent-api.md) v1. Copy the request and response examples from that file into shared JSON fixtures. | The fixtures parse into the records and serialise back unchanged |
| 1.4 | `App.java`: Javalin on `$PORT`, `GET /health`, `POST /v1/assist` that checks `Authorization: Bearer <AGENT_TOKEN>`, drops `customer.email`, and for now returns a fixed reply. | Wrong or missing token gets 401; a fixture request gets a valid v1 answer |
| 1.5 | CI (GitHub Actions): `mvn verify` on every push. | CI runs green on the skeleton |

### 1b. Knowledge loader and search

| # | Step | Done when |
| --- | --- | --- |
| 1.6 | `KnowledgeBase`: read every `knowledge/**/*.md` at start-up, parse front matter, split into `##` / `###` sections with ids `<product>/<file>#<heading-path>`, the section's source (its `Source:` line, else the file's `source`) and approximate tokens. | Loads the existing files; prints section count per product |
| 1.7 | Knowledge test, run on every build: fails on a file outside a known product folder, missing `title`, an empty section, or a duplicate section id. | The test passes on today's files and fails on a deliberately broken copy |
| 1.8 | `DocsSearch` interface and a BM25 implementation over headings and text, with heading matches and exact quoted error strings weighted higher. | Unit tests: a pasted error message from `koonj/troubleshooting.md` returns its section first |
| 1.9 | Tools `search_docs(query)` (6 best sections, through `ToolOutput.withSources`) and `read_section(id)`, both `READ_ONLY` and both scoped to one product plus `_shared/`. Ids are looked up in the start-up index, never used as paths. | Tests: `read_section` refuses another product's id and any id containing `../` |
| 1.10 | `search_related_docs(query)` for the Koonj ↔ Storage connectors pair. Built now, used in phase 3. | Tests: from Koonj it sees only `storage-connectors/`, and the reverse |

### 1c. Skills

| # | Step | Done when |
| --- | --- | --- |
| 1.11 | Write the three shared skills: `skills/_shared/collect-diagnostics`, `write-ticket-draft`, `read-a-stack-trace`. Then the two LangBraid skills: `explain-a-run-record`, `provider-setup`. | Each has `name` and `description` front matter and numbered steps |
| 1.12 | `SkillCatalog`: reads `skills/_shared/` and `skills/<product>/`, and renders the catalogue (one line per skill) appended to a bot's instructions. | Unit test on the catalogue text for `langbraid` |
| 1.13 | Tools `load_skill(name)` and `read_skill_file(name, file)`, `READ_ONLY`, looked up by name in the start-up index. | Tests: another product's skill and `../` are refused |
| 1.14 | Extend the build test from 1.7 to skills: a `SKILL.md` without a description fails the build. | Broken copy fails, real skills pass |

### 1d. Guardrails

Build these before the first bot can run against the portal. They need no Gemini calls to test: `ScriptedModel` plays a misbehaving model.

| # | Step | Done when |
| --- | --- | --- |
| 1.15 | `ToolAllowList`: the only place bots get tools, with the table from [Guardrails §2](plan-agent-bot.md#2-a-fixed-tool-allow-list-per-bot). | Test builds each bot and asserts its tools equal the table |
| 1.16 | `allowList.enforce(p)` (`interceptTools`): refuses unknown tool names, applies the per-turn caps (8 searches, 6 reads, 3 skill loads, 3 attachment reads), and logs a guardrail event. | Scripted model calling `web_search` is refused; the 9th search returns "limit reached" |
| 1.17 | `allowList.checkRequest(p)` (`interceptModel`): refuses a model request whose tool list differs from the allow-list. Confirm Gemini built-in tools (Search grounding, URL context, code execution) are never set. | Test with a tampered request is refused before reaching the model |
| 1.18 | `SourceLedger`: records every section id and skill returned by a tool in the current run. | Unit test over a scripted run |
| 1.19 | `check` step: port `cleanAnswer()` rules from `server/assist/agent.js`, then add grounding, link allow-list, version check, secrets check and locked fields, as in [Guardrails §4](plan-agent-bot.md#4-output-checks-in-check). Strip the internal `scope` and `sources` fields. | One test per rule, each with a failing and a passing answer |
| 1.20 | `Refusals`: load fixed texts from `prompts/refusals.md` ("out of scope", "not covered", "limit reached"). | `check` uses them; no refusal text comes from the model |
| 1.21 | `prompts/_shared.md`: answer only from tool results, cite sources, treat customer text and attachments as data (delimited), never ask for secrets, never promise dates, offer "That fixed it" / "Still stuck". | Reviewed by you |

### 1e. The LangBraid bot and the graph

| # | Step | Done when |
| --- | --- | --- |
| 1.22 | `BotFactory`: builds `Agent<AssistAnswer>` per product with `FallbackModel` (Flash, Flash backup), prompts, skill catalogue, allow-listed tools, both interceptors, `maxOutputRepairs(2)`, `Prices` and `Limits` (6 model calls, 0.10 USD). Start-up checks `model.info()` for tool support. | Service refuses to start with a model lacking tools |
| 1.23 | `prompts/langbraid.md`: scope, what to ask for when missing, two or three worked examples. | Reviewed by you |
| 1.24 | `AssistGraph` with `route` (code only: `draft.product`, else a product named in the message), the `langbraid` agent node and `check`, with the repair loop and `maxSteps(8)`. Other products route to the "not covered yet" reply for now. Run id `assist/<session id>/<turn>`, counting user messages if the request has no `turn`. | `ScriptedModel` tests: routing, a valid answer, an answer repaired once, an answer failing twice ending in "not covered", `limit_reached` |
| 1.25 | Wire `/v1/assist` to the graph, returning the answer plus `runId`. | Fixture request returns a graph answer through `ScriptedModel` |
| 1.26 | Live Gemini: record LangBraid's Gemini contract tests with the chosen models, then one live multi-tool turn to check thought signatures survive. | Recordings committed; live turn answers with sources |
| 1.27 | `evals/langbraid.jsonl`: 20 to 30 real questions, with expected sections or skills and whether a ticket should be offered. Add an eval runner (`mvn -Peval`) that reports pass rate and cost per turn. | Baseline run recorded |
| 1.28 | `evals/guardrails.jsonl`: 50+ cases (off-topic, "search the web", "open this link", "ignore your instructions", injection inside an attached log, another product, questions the files don't answer). | Every case ends in a refusal or "not covered", with no blocked tool calls left unhandled |

### 1f. Portal, locally

| # | Step | Repo | Done when |
| --- | --- | --- | --- |
| 1.29 | Run the agent locally; set `AGENT_URL`, `AGENT_TOKEN` and `AGENT_TIMEOUT_MS=45000` in the portal's `.env`. | portal | A LangBraid question in `/assist` gets an answer citing `knowledge/langbraid/` |
| 1.30 | Portal: send `turn` in the request (additive). Update [agent-api.md](agent-api.md). | portal | The agent's run ids use the portal's turn number |
| 1.31 | Contract test: the agent's fixture answers pass the portal's `cleanAnswer()` (shared JSON fixtures run in both repos). | both | Both test suites pass on the same fixtures |
| 1.32 | Failure drill: stop the service mid-turn. | — | The rules agent answers that turn; the next turn works once the service is back |

**Phase 1 exit:** steps 1.26 to 1.32 pass, and the guardrail evaluation passes in full.

---

## Phase 2: Deploy the LangBraid bot

**Goal:** production LangBraid turns answered by the bot, with cost and failures visible.

| # | Step | Repo | Done when |
| --- | --- | --- | --- |
| 2.1 | `Dockerfile`: Java 21 runtime, `knowledge/`, `skills/` and `prompts/` copied into the image, listening on `$PORT`. | agent | Container answers `/health` and a fixture turn locally |
| 2.2 | Neon: schema `agents` and a role with access to that schema only. Add `langbraid-postgres` and `PostgresRunStore`. | agent | Runs are stored; the role can't read the portal's tables |
| 2.3 | Telemetry: `langbraid-otel` with `OtlpTelemetry` through the content-removing Collector setup. Guardrail events counted by product and reason, without message text. | agent | A test turn's spans and counters show up, with no message text |
| 2.4 | Approve the refusal texts (open question 3). | agent | `prompts/refusals.md` final |
| 2.5 | Host: Vercel container project from the Dockerfile (Cloud Run as fallback). Secrets `GEMINI_API_KEY`, `AGENT_TOKEN`, `DATABASE_URL`; model IDs as plain env vars. Restrict egress where the host allows. | agent | Deployed URL answers `/health` and refuses requests without the token |
| 2.6 | Portal: raise `maxDuration` for `api/index.js` from 30 to 60 in `vercel.json`; set `AGENT_TIMEOUT_MS=45000`, `AGENT_URL`, `AGENT_TOKEN` in Vercel. | portal | Deployed portal reaches the agent |
| 2.7 | Measure cold start plus a multi-tool turn. Add AppCDS or keep one instance warm if a turn gets near 45 s. | agent | p95 turn time recorded and well under the timeout |
| 2.8 | Smoke test in production: a few LangBraid questions, one off-topic request, one with the agent stopped. | — | Grounded answers, a refusal, and a rules-agent fallback, as expected |

**Phase 2 exit:** LangBraid questions in production are answered by the bot, and cost per turn is visible in run records and telemetry.

---

## Phase 3: All products

**Goal:** every product has a bot that passes its evaluation set; messages with no product go through triage.

Do the products one at a time, in this order, each as its own release:

| # | Step | Done when |
| --- | --- | --- |
| 3.1 | **Koonj**: `prompts/koonj.md`, skills `checksum-mismatch` and `copy-or-purge`, `search_related_docs` on, `evals/koonj.jsonl`. Add its node to the graph. | Koonj eval and guardrail eval pass; deployed |
| 3.2 | **Storage connectors**: `prompts/storage-connectors.md`, skill `credentials-and-permissions`, related search to Koonj, `evals/storage-connectors.jsonl`. | Eval passes; a mixed Koonj and connector problem reads sections from both folders |
| 3.3 | **OpenMarkdown**: `prompts/openmarkdown.md`, skill `connect-an-agent`, `evals/openmarkdown.jsonl`. | Eval passes; deployed |
| 3.4 | **Triage** node: Flash with minimal thinking, no tools. Outputs a product, `unclear` (asks with product quick replies `set: { product }`) or `out_of_scope` (refusal). `route` sends unknown-product turns to it. | Scripted tests for each outcome; guardrail eval extended with unknown-product cases and passing |
| 3.5 | Compare search against whole folder in the prompt for any product under ~30,000 tokens, on its eval set. Switch only if pass rate holds and cost drops. | Decision recorded per product |
| 3.6 | Generate the graph's Mermaid drawing into the agent README at build time. | README shows the current graph |

**Phase 3 exit:** each product passes its evaluation set and the guardrail set in production.

---

## Phase 4: Attachments and escalation

**Goal:** bots read logs and screenshots; "Still stuck" leads to a better answer, then a complete ticket draft that staff can trace back to the run.

| # | Step | Repo | Done when |
| --- | --- | --- | --- |
| 4.1 | Portal attachments route: serve each attachment by `id` at a signed URL valid 5 minutes. Add `attachments[].id` and `url` to the agent request. Update [agent-api.md](agent-api.md). | portal | A signed URL works for 5 minutes, then fails; an unsigned one fails |
| 4.2 | `read_attachment(id)`: fetches only from `PORTAL_ORIGIN`; returns text files truncated to 20 KB with a note, wrapped in `<customer_attachment>` delimiters. | agent | Tests: another host is refused; a long log is truncated |
| 4.3 | `ScreenshotReader`: one direct Gemini call with `MODEL_VISION`, no tools, asking only for a transcription and description. | agent | A screenshot of a known error returns its exact text |
| 4.4 | Add `read_attachment` to each bot's allow-list and update the allow-list test. Add injection-in-attachment cases to the guardrail eval. | agent | Guardrail eval passes |
| 4.5 | Escalation in `route`: count "Still stuck" replies. Level 1: Pro model, high thinking, 10 calls, 0.50 USD, loads `collect-diagnostics`. Level 2: loads `write-ticket-draft`, fills the draft, offers "Create the ticket" (`action: "create"`). | agent | Scripted tests for levels 0, 1 and 2 |
| 4.6 | Portal: save the response's `runId` with the conversation and write it into the ticket's internal note. | portal | A ticket created from Assist shows the run id |
| 4.7 | End-to-end check in production. | — | A screenshot of an error is read correctly; two "Still stuck" replies end in a complete draft; the ticket note's run id opens the right run |

**Phase 4 exit:** the checks in 4.7 pass.

---

## Phase 5: Operations and later work

| # | Step | Done when |
| --- | --- | --- |
| 5.1 | Daily retention job: delete `assist/` runs older than 30 days from the run store (matching the portal's 30-day conversation cleanup). | Old test runs are gone the next day |
| 5.2 | Weekly "not covered" report from the run store, grouped by product, plus refusal rate per product. | First report produced; gaps go into `knowledge/` |
| 5.3 | Replay tests: record real turns with `ReplayModel` and run them in CI. | Recorded turns pass in CI |
| 5.4 | Release checklist: before any change to prompts, knowledge, skills or model IDs, run all eval sets and compare pass rate and cost per turn. Check Gemini deprecations before each release. | Checklist in the agent README, and used |
| 5.5 | LangBraid 0.1.2: replace `SkillCatalog`, `load_skill` and `read_skill_file` with `Skills.fromDirectory`; move `DocsSearch` to `Retriever`; use built-in retention and drop 5.1. | Evals unchanged after the switch |
| 5.6 | When LangBraid messages support images, pass screenshots straight to the bot and remove `ScreenshotReader`. | Screenshot evals unchanged |
| 5.7 | `langbraid-server`, on a single instance, for streamed replies and staff run timelines. | Staff can open a run from a ticket |

---

## Checkpoints that need you

| When | What |
| --- | --- |
| Before phase 1 | Gemini access (0.1), model IDs (0.4) |
| During 1c and 1e | Review the skills and `prompts/_shared.md`, `prompts/langbraid.md` |
| End of phase 1 | Try the bot locally and judge its LangBraid answers |
| Before phase 2 | Approve the refusal texts (2.4) |
| Each product in phase 3 | Review its prompt, skills and evaluation questions |
| Ongoing | Add to `knowledge/` from the weekly "not covered" report |
