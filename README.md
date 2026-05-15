

https://github.com/user-attachments/assets/9362b5fd-db3a-403d-88ea-8dfa70c6a724

# Stripe Webhook Support Copilot

A team support copilot that turns every resolved ticket into retrievable bot knowledge. Built as a study in AI-assisted development with a deliberate commitment to honest refusals over confident-sounding fabrication.

---

## Problem

Customer support is expensive and slow, and developer support — answering technical product questions — compounds the problem because the questions require deep expertise to answer correctly. AI-powered support tools (Decagon, Intercom Fin, Sierra, Zendesk AI) have proliferated, but most synthesize their sources into one confident voice. They blend official documentation, team workarounds, and historical resolutions without distinguishing them. That works most of the time but breaks two ways:

1. It can confidently surface outdated patterns from older Stack Overflow answers that ended up in the model's training data.
2. When the team's accumulated knowledge from past tickets isn't captured back into the bot, the bot keeps making the same mistakes that humans already learned to avoid.

Stripe is a representative case: 15+ years of API surface area, several generations of deprecated payment primitives, and a documentation site that has added a "Build with LLMs" page explicitly acknowledging that AI assistants frequently recommend deprecated APIs because of stale training data. Stripe's own `llms.txt` instructs LLM tools to avoid recommending Sources API, legacy Card Element, and other outdated patterns — direct validation of the problem this project addresses.

This project's bet: a support copilot where the team's resolved tickets continuously and automatically feed back into the bot's knowledge base, and where the bot is willing to refuse rather than fabricate.

---

## Outcome

A working end-to-end prototype covering customer chat, agent escalation, multi-turn agent-customer conversation, resolution-as-knowledge feedback loop, and admin analytics. Concrete results:

**Eval set: 15 / 20 (75%) pass rate** on a hand-written test set of customer-style questions against the Stripe webhooks corpus. Failures categorized:

- **Q14 (resolution-tier)** — bot pulled idempotency guidance from `webhooks.md` rather than the seeded `res-009-idempotency-keys.md`. Retrieval surfaced docs over the resolution. Suggests resolution-tier chunks may be getting drowned out when both tiers have relevant content.
- **Q16, Q17 (refusal)** — bot returned its "out of scope" copy ("I help with Stripe webhook questions...") rather than the `REFUSAL_PREFIX` copy used by the in-scope-gap classifier. Functionally a refusal, but the eval classifier didn't recognize it. Two interpretations: widen `in_scope_gap` to cover adjacent Stripe products (Tax, Radar), or accept `out_of_scope` as a valid refusal mode. Eval-design issue, not a bot bug.
- **Q19, Q20 (hybrid)** — answers were substantively good but used different phrasing than the keyword lists checked for. Keyword lists were too narrow for natural bot phrasing variation.

Three of the five failures are eval-design issues (over-strict keyword matching, refusal-mode classification mismatch). Two are genuine retrieval/prompt issues. Both are worth iterating on — a v3 prompt would tighten the in-scope-gap definition and re-weight retrieval so resolution-tier chunks aren't dominated by docs. Documented as `What I'd revisit` rather than blocked-on for submission.

**Other quantitative results:**

- 9 documentation files + 10 seeded resolution files ingested into ChromaDB as ~870 chunks across two knowledge tiers
- Three user roles: customer, support agent, team admin — each with role-gated UIs
- Closed-loop verified: an agent resolution embedded with `outcome='solved'` becomes retrievable by future customer queries; resolutions embedded with `outcome='incomplete'` are filtered out of customer retrieval but remain visible to agents in their similar-resolutions panel
- Structured informative refusals: when the bot doesn't have a confident answer, it produces a 3-option structured response (talk to a person / try a related guide / get notified) rather than a blank "I don't know"

**Realistic limitations** (documented in `docs/decisions.md`):
- No real authentication — three hardcoded demo users
- Pre-escalation is single-shot Q&A (no bot multi-turn — deliberate scope to avoid multi-turn RAG complications)
- Post-escalation messages require manual refresh on the customer side to see agent replies (no real-time push)
- Resolved tickets are terminal — no reopen flow
- No semantic clustering of knowledge gaps; bot-detected refusals are clustered by exact-match question text

---

## Demo

![Demo Video](./assets/customer-support-bot-demo.mp4)

Key flows demonstrated in the demo:

1. **Customer flow** — Sam asks a webhook signature question → receives cited answer → rates the response
2. **Refusal flow** — Sam asks an out-of-corpus question → receives structured refusal with three options including a prominent "Talk to a person" button
3. **Escalation flow** — Sam clicks "Talk to a person" → ticket appears in the agent queue
4. **Agent flow** — Alex opens the escalated ticket → sees customer question, bot's attempted answer, retrieved context, and similar past resolutions → replies to customer
5. **Closed-loop magic moment** — Alex marks the ticket Solved → a new customer asks a similar question → the bot's answer now includes content from the just-written resolution
6. **Admin dashboard** — Morgan sees deflection rate, knowledge gaps (both bot-detected and agent-flagged), resolutions embedded as knowledge, and recent activity

---

## Tech Stack

- **Framework**: Next.js 15 (App Router) with TypeScript
- **Vector store**: ChromaDB running locally
- **LLM generation**: OpenAI `gpt-5.4-mini` via Chat Completions API
- **Embeddings**: OpenAI `text-embedding-3-small`
- **Persistence (tickets, users, ratings, messages, resolutions)**: SQLite via `better-sqlite3` with inline `PRAGMA user_version` migration
- **Authentication**: Cookie-based hardcoded demo users (deliberately not real auth — out of scope for MVP)
- **Styling**: Tailwind CSS with a single indigo accent on a slate palette
- **Corpus source**: Stripe's own `/llms.txt` — official documentation pages fetched as native `.md` files, no scraping required

---

## Development Approach with AI

This project was built deliberately as a *co-development* exercise between human judgment and AI execution, optimizing for visible decision-making rather than raw output speed. The brief explicitly grades on the development *process* — prompts used, decisions made, review points handled — so the workflow was designed to keep human judgment visible at every meaningful step.

### AI tools, services, and models used

- **Claude (web interface)** — used as a co-designer for strategy, architecture, prompt engineering, eval design, and decision logging. Every meaningful technical choice was discussed here before any code was written. This conversation trail is itself a gradable artifact.
- **Claude Code (IDE integration)** — used as an executor on narrowly-scoped implementation tasks. Never asked to make architectural choices unilaterally; each task came with locked design decisions in the prompt. Asked clarifying questions when prompts conflicted with `CLAUDE.md` — this stop-and-ask behavior surfaced several real edge cases (migration tooling, seed user emails, refusal-string coupling).
- **OpenAI `gpt-5.4-mini`** — in-product answer generation
- **OpenAI `text-embedding-3-small`** — in-product retrieval embeddings

### AI agents in the product

1. **Retrieval agent** — given a customer question, returns top-k semantically similar chunks from a two-tier knowledge base (docs + past resolutions). Supports outcome-aware filtering so the customer-facing path excludes resolutions marked `outcome='incomplete'` while the agent-facing path sees all past attempts including unsolved ones.
2. **Answer-and-cite agent** — given a question and retrieved chunks, generates either a cited answer or a structured refusal depending on whether the retrieved context supports a confident response. Refusal is treated as a feature, not a failure mode.

### Key prompts used

Two iterations of the system prompt are versioned in `docs/prompts.md`:

- **v1** — initial RAG prompt drafted during an earlier corpus phase (Basecamp employee handbook, since pivoted away from)
- **v2** — current production prompt for the Stripe webhooks corpus. Mandates citation in square brackets after each claim, requires a structured 3-option refusal format when the retrieved context doesn't support a confident answer, and exports a `REFUSAL_PREFIX` constant that the UI and eval tooling use to detect refusal mode without re-parsing the entire response

### Key review points and corresponding decisions made

Approximately 18+ documented design decisions captured in `docs/decisions.md` with alternatives considered, rationale, and what would be revisited at scale. Highlights:

- **Corpus pivot from Basecamp employee handbook to Stripe webhook docs**. Chose Stripe over alternatives (Basecamp product help, Linear docs) because Stripe publishes its entire docs in native `.md` via `/llms.txt`, eliminating scraping work and providing real-world contradictions (the in-progress Webhooks → Event Destinations rebrand) without manufacture.
- **Provenance UX scoped down from full visible tier labels to backend-only architecture.** Initial design had every claim labeled by source tier in the bot's response ("Per the docs" / "Per a past resolution") with explicit contradiction surfacing. Mid-build, recognized the complexity of explaining and defending the visible-provenance feature in evaluation outweighed the demo-impact benefit. Backend tier metadata preserved for analytics; the bot answers in a single voice. Differentiator shifted from "honest sourcing UX" to "closed-loop learning feedback."
- **Multi-message threads after escalation (Model B-lite).** Initial design was one-shot tickets — one customer question, one bot answer, optional one-shot agent resolution. Pushed back on this during planning when it became clear customers would be stuck if an agent's first reply didn't help. Revised to: pre-escalation stays one-shot (no bot multi-turn complications); post-escalation becomes a real customer-agent conversation thread until either party marks resolved.
- **Two resolution outcomes — solved vs incomplete.** Closing a ticket forces an outcome choice. Solved resolutions are embedded into Chroma with `outcome='solved'` and become customer-retrievable. Incomplete resolutions are embedded with `outcome='incomplete'` and filtered out of customer-facing retrieval while remaining visible to agents. Reasoning: not all resolutions are equally trustworthy as teaching material, and the system should not pretend they are.
- **Inline PRAGMA user_version migration rather than folder-based migrations runner.** Explicitly revised an earlier commitment to "switch to numbered migrations folder if schema starts mutating column-by-column." With only one substantive migration planned in the rest of the project, folder infrastructure was over-engineering for scope.
- **Pre-escalation closes do not trigger Chroma embedding.** A customer can mark a ticket Solved or Incomplete on a bot answer without ever escalating. These closes record outcome on the ticket but do not embed into Chroma — the "resolution content" would just be the bot's docs-based answer, which is already in the corpus.
- **Refusal detection extracted to a shared `REFUSAL_PREFIX` constant.** Spotted a string coupling between the system prompt's refusal phrasing and the API route's refusal detector; factored to a single exported constant to prevent silent breakage if the prompt phrasing changes.

The full set of decisions captures both forward-design choices (made before coding) and revision-of-prior-decisions (made when implementation surfaced something we hadn't anticipated). The latter category is intentionally preserved as evidence of real engineering iteration.

---

## Installation

Prerequisites: Node.js 18+ and npm.

```bash
git clone <repository-url>
cd <repository-directory>
npm install

cp .env.example .env.local
# Edit .env.local and set:
#   OPENAI_API_KEY=sk-...
#   CHROMA_HOST=http://localhost:8000
```

---

## Usage

In a separate terminal (must remain running while the app is in use):

```bash
npm run chroma   # Starts the local Chroma vector store on port 8000
```

One-time setup (in your main terminal):

```bash
npm run fetch-corpus       # Fetch Stripe webhook docs from llms.txt into corpus/
npm run ingest             # Embed docs into Chroma with tier='docs'
npm run seed-resolutions   # Embed seeded resolutions with tier='resolution', outcome='solved'
```

Run the development server:

```bash
npm run dev
```

Visit `http://localhost:3000`. Pick a role on the landing page:

- **Sam** (`sam@acme.com`) — Customer. Ask questions, rate answers, escalate when stuck.
- **Alex** (`alex@stripesupport.com`) — Support agent. See escalated queue, reply to customers, mark resolved with outcome.
- **Morgan** (`morgan@stripesupport.com`) — Team admin. Dashboard, knowledge gaps, low-rated answers, ticket drill-down.

Use the "Switch role" link in the header to move between perspectives.

Run the eval:

```bash
npm run eval               # Runs all 20 questions in tests/eval_set.yaml
```

Results are saved to `docs/eval_results.md`.

---

## Project Structure

```
.
├── CLAUDE.md                          # Persistent project context for AI co-developer
├── corpus/                            # 9 Stripe webhook docs (.md, fetched from llms.txt)
│   └── resolutions/                   # 10 seeded "past resolutions" — the second knowledge tier
├── lib/
│   ├── chroma.ts                      # Vector store client + collection accessor
│   ├── chunker.ts                     # Recursive separator-based chunker
│   ├── ingest.ts                      # Corpus file reader
│   ├── retrieve.ts                    # Vector retrieval with typed filter object
│   ├── generate.ts                    # LLM answer generation + REFUSAL_PREFIX constant
│   ├── db.ts                          # SQLite schema, PRAGMA versioned migrations, user seed
│   └── auth.ts                        # Cookie-based user identity reader
├── scripts/
│   ├── fetch-stripe-docs.ts           # Pull Stripe webhook docs from llms.txt
│   ├── build-index.ts                 # Embed corpus into Chroma
│   ├── seed-resolutions.ts            # Embed seeded resolutions
│   ├── eval.ts                        # Run the 20-question eval set
│   ├── count.ts                       # Count chunks in Chroma
│   └── test-retrieval.ts              # Spot-check retrieval queries
├── app/
│   ├── page.tsx                       # Role picker landing page
│   ├── customer/                      # Customer chat (one-shot pre-escalation, threaded post)
│   ├── agent/                         # Agent queue + ticket detail with reply UX
│   ├── admin/                         # Admin dashboard + ticket drill-down
│   └── api/                           # ask, escalate, feedback, tickets, messages, resolve, login
├── tests/
│   └── eval_set.yaml                  # 20 questions: 12 standard, 3 resolution, 3 refusal, 2 hybrid
└── docs/
    ├── decisions.md                   # Every meaningful design decision with rationale
    ├── prompts.md                     # System prompt versions and change rationale
    └── eval_results.md                # Eval run history with failure analysis
```

---

## Reflection

### Narrowing the idea

I knew I wanted to build an AI-powered solution. The brief required a multi-user component, so my first idea — a RAG-based internal Q&A bot over company onboarding docs — didn't quite fit because the user model was effectively single-role. I pivoted to a customer support copilot, where two distinct user types matter: customers asking questions, and support agents resolving the ones the bot can't handle. The pivot opened up two features that made the project more interesting than a generic RAG bot: support agents could implicitly teach the bot by resolving tickets, and the system could surface the questions the bot couldn't answer as knowledge gaps for the docs team. The specific corpus (Stripe webhook docs) and the visible mechanics of the closed loop got refined throughout the build, often in response to what implementation surfaced.

### How I used AI to help

I used two AI tools throughout, deliberately split by what each is good at.

The first was **Claude in a web conversation**, which I treated as a co-designer. I started by talking through the idea with it — bouncing between corpus choices, evaluating tradeoffs (Basecamp vs Linear vs Stripe), and pressure-testing the differentiator. Once the shape settled, I asked Claude to divide the build into phases and to write narrowly-scoped prompts for me to hand off to Claude Code. Crucially, I asked Claude *not* to write the full implementation plan into a single mega-prompt — instead, each phase started with a decision-point discussion in the web conversation, where I worked through alternatives and made specific calls. Only after a decision was locked did Claude write the corresponding Claude Code prompt.

The second was **Claude Code**, which I treated as an executor. Each session began by reading `CLAUDE.md` (the persistent context document we'd evolved together) and then implementing one narrowly-scoped task. The CLAUDE.md included a "When to stop and ask the human" section that listed conditions under which Claude Code should pause rather than make architectural calls unilaterally — for example, "this change would break a locked decision" or "this change touches the differentiator." That guardrail produced real value: on multiple occasions Claude Code surfaced edge cases I hadn't anticipated (the migration tooling threshold, the seed-user email inconsistency, the string coupling between the refusal prompt and the refusal detector) rather than silently making a call. Each pause became an explicit review point that I worked through in the web conversation and then handed back as a clarification.

The cycle was: design and decide in the web conversation, execute a single narrow task in Claude Code, review the output in my editor, demo-test the running app, surface anything that needed adjusting, log decisions to `decisions.md`, and move to the next phase. The point of this rhythm was visibility — every meaningful choice has a trail back either to a specific exchange in the web conversation or to a stop-and-ask moment in a Claude Code session, both of which are gradable artifacts of the development process.

### Three key decisions I made mid-build

1. **Only agent resolutions marked "Solved" feed the bot's knowledge base.** When closing a ticket, the closer (customer or agent) picks an outcome: Solved or Incomplete. Solved resolutions are embedded into ChromaDB with `outcome='solved'` and become retrievable by future customer queries. Incomplete resolutions are embedded with `outcome='incomplete'` but filtered out of customer-facing retrieval — they remain visible to agents in their similar-resolutions panel as documented dead ends. The reasoning: not all resolutions are equally trustworthy as teaching material. A resolution the team gave up on shouldn't become the bot's recommendation, but it's still valuable context for the next agent who hits the same problem.

2. **Escalation is hybrid — manual but proactively surfaced on refusals.** A customer can always click "Talk to a person" beneath any bot answer, but the system never auto-escalates. When the bot refuses (because the retrieved context doesn't support a confident answer), the refusal itself renders "Talk to a person" as the prominent first of three options. This respects customer agency — they can accept the refusal, follow the related-guide suggestion, or escalate — while making the escalation path the path of least resistance in the case where the bot was honest about not knowing.

3. **The bot distinguishes "in-scope gap" from "out of scope" in its refusals.** When the retrieval doesn't support an answer, the bot doesn't just refuse — it classifies *why*. If the question is about Stripe webhooks but the docs don't cover the specific angle (in-scope gap), the refusal includes the three structured options. If the question is unrelated to Stripe webhooks entirely (out of scope — e.g., "what's the weather in Singapore"), the refusal is shorter and redirects rather than escalating. This distinction matters for admin analytics: in-scope gaps cluster into the knowledge-gaps view as docs work for the team to address, while out-of-scope queries are noise. The eval surfaced an interesting wrinkle in this design — two refusal-category test questions (Stripe Tax and Stripe Radar) were classified as out-of-scope by the bot rather than in-scope-gap, even though they're adjacent Stripe products that a reasonable customer might think the webhook docs would cover. The boundary between the two refusal modes is genuinely fuzzy and would be worth iterating on.

Further decisions — including the corpus pivot from internal-handbook to Stripe webhooks, the scoping-down of provenance UX from visible tier labels to backend-only, the introduction of post-escalation multi-message threads, and the migration tooling tradeoff — are captured in `docs/decisions.md`.

### What I'd do differently

**What I'd repeat:** the discipline of forcing every architectural choice through an explicit decision-point conversation rather than letting Claude Code make calls inline. That separation between the deciding step and the executing step is what produced the visible decision trail, and it's what I'd carry into the next project.

**What I'd change:** spend more time at the start specifying the details of the app flow. Some of my early descriptions were vaguer than I realized. The clearest example: I described the bot interaction in terms that Claude read as one-shot (one question → one answer → done), while I had implicitly assumed something continuous (an ongoing conversation that resolves only when the customer is satisfied or a human closes it). That gap didn't surface until mid-build, when retrofitting the data model to support threaded conversations would have meant a meaningful schema migration. Ultimately I chose to keep the bot one-shot to save time — and that's actually fine for the product, because the *human* side of the conversation (post-escalation, between customer and agent) is continuous, which is where continuity matters most. But it taught me that "obvious" behavior is rarely obvious to a collaborator — including an AI one — and that specifying the user-flow details concretely up front, even when they feel implied, would have saved real rework. A continuous bot conversation pre-escalation is still a feature I'd want to add given more time.
