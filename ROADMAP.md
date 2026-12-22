# SaveNotes AI — What We Focus On Next

> **The core idea:** Save your notes, code snippets, and PDFs once. Ask them anything and get answers with **exact passage & page receipts** — in the web app **or** right inside Cursor, Claude, and any MCP agent.

---

## Why People Will Choose SaveNotes AI

Most AI note apps fail for one of two reasons:
1. **Too much friction to save things** — leaving your workflow to pick folders, tags, and templates kills the habit in two weeks.
2. **Hard to trust AI answers** — polished summaries without proof make people double-check everything manually and eventually stop using the app.

**Our unfair advantage:**
- **Verifiable receipts:** Every claim links to `[n]` and jumps straight to the exact PDF page or highlighted passage.
- **Hybrid search:** Semantic search (`pgvector`) + BM25 keyword search (`lakebase_text`) merged with RRF, so both concepts and exact terms work.
- **Hosted MCP server:** Your notes follow you into Cursor, Claude, and other AI tools — no copy-pasting, no local-only vault lock-in.

---

## 4 Gaps Holding Back Real Users Today

Before adding shiny features, these four gaps would cause new users to bounce:

1. **Chats forget the previous message** — Every follow-up question in `/chats` currently runs as a brand-new search with zero conversation history.
2. **Sidebar search only checks the current 10 notes** — `GET /notes` doesn't support server-side search yet, so notes on page 2+ look "missing."
3. **MCP tools lack fast raw search** — Agents can only paginate `list_notes` or trigger a full LLM call via `ask_notes`. They need a fast `search_notes` tool.
4. **First-2-minute drop-off** — The landing page doesn't show off MCP yet, and new signups land on an empty workspace with no bulk import.

---

## Priority Roadmap

### P0 — Fix Trust & Day-1 Friction (Build First)
*Goal: Make the first 5 minutes magical and make daily retrieval rock-solid.*

- [ ] **Multi-turn chat memory** — Rewrite follow-up questions using recent chat turns before running hybrid search, and pass recent turns to the LLM.
- [x] **Server-side title search (`GET /notes?q=...`)** — Search across *all* notes by title, not just page 1.
- [ ] **Content/tag search + `Ctrl+K` quick jump** — Extend sidebar search beyond titles and add a command palette.
- [ ] **Smarter MCP tools**
  - [x] Add `search_notes(query, noteId?, limit?)` returning ranked chunks directly from hybrid search (fast, no extra LLM call).
  - [ ] Add optional `noteId` / `tags` filtering to `ask_notes`, and `q` / `tag` filtering to `list_notes`.
  - [ ] Add a 1-click **"Add to Cursor"** deeplink and copyable snippets for Claude Desktop / Claude Code on the MCP page.
- [ ] **Zero-blank-canvas onboarding** — Showcase MCP on the `/` landing page, and let new users drag-and-drop multiple `.md`, `.txt`, or `.pdf` files at once (or load starter notes in 1 click).

---

### P1 — Build the Daily Habit & Organic Growth (Build Second)
*Goal: Make capturing effortless and give users a reason to share SaveNotes AI with teammates.*

- [ ] **Save any URL (`POST /notes/from-url`)** — Paste a blog post, docs page, or GitHub README → save clean Markdown → auto-index.
- [ ] **Streaming answers (SSE) + "Save as Note"** — Stream tokens for instant feedback, and turn any great cited answer into a permanent note with one click.
- [ ] **Shareable "Answer with Receipts" links (`/s/:slug`)** — Read-only snapshot of a question, answer, and expandable source excerpts that devs can drop into Slack, PRs, or Discord.
- [ ] **Zero-friction quick capture** — Let users save a note without typing a title; let the background worker auto-generate a title and tags.
- [ ] **OAuth 2.1 for Hosted MCP** — Two-click browser sign-in for Claude web/mobile, ChatGPT, and Cursor instead of pasting API keys.

---

### P2 — Stickiness & Monetization (After Traction)
*Goal: Deepen power-user workflows once weekly active users are growing.*

- [ ] **Tag-scoped / Collection chats** — Ask across a subset of notes (e.g. only `#system-design` or `#interview-prep`) without heavy folder trees.
- [ ] **Browser clipper extension** — Highlight text on any page → right-click → Save to SaveNotes AI.
- [ ] **Free vs. Pro tier** — Keep hosted MCP **free** (it's our best acquisition hook); charge for higher PDF/URL limits, OCR for scanned PDFs, and higher AI usage.

---

## What We Are NOT Building Right Now

To stay fast and focused, we are intentionally skipping:
- **Graph views / backlink webs** — Look cool in screenshots, rarely improve retention.
- **Rebuilding a Notion-style block editor** — Clean Markdown + split preview + code snippets is plenty for developers.
- **Real-time multiplayer editing** — Win single-player developer memory first.
- **Generic AI "rewrite / make longer" buttons** — Dilutes our "strictly grounded in your sources" trust promise.

---

## Next Up: Sprint 4 Focus

Ship the **P0 bundle**, deploy all three services (Backend + MCP on Render, Frontend on Vercel), and launch to early developer communities (`r/cursor`, Hacker News, Product Hunt) with the live demo + 1-click Cursor MCP setup.
