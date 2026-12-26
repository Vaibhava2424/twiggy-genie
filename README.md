# Twiggy Genie

Order food from any AI assistant over MCP — or inside Genie, Twiggy's own streaming web agent.

Seeded with **120 restaurants** and **3,000 dishes** across 6 Indian cities (Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, Pune), keeping all official dataset IDs (`R001`–`R120`, `D0001`–`D3000`) intact.

## Architecture

```text
User (Web / Voice / External AI)
  → AI Assistant (Genie Agent or Claude Desktop / Cursor)
    → Authenticated Remote MCP Server (/mcp, Streamable HTTP + Bearer Auth)
      → Shared Commerce API & Code-Level Guardrails
        → SQLite Database (sql.js, atomic file persistence)
```

See [ARCHITECTURE.md](ARCHITECTURE.md) for the full Mermaid diagram, confirmation-ID security model, and injection defense layers.

## Tech Stack
- **Backend**: Node.js 22, TypeScript, Express 5, Zod
- **MCP**: Official `@modelcontextprotocol/sdk` (`StreamableHTTPServerTransport` + `InMemoryTransport`)
- **Database**: SQLite via `sql.js` (zero native builds, atomic temp-file persistence)
- **Frontend**: React 19, Vite 6, Tailwind CSS, Lucide Icons, Web Speech API (voice in/out)
- **Agent**: OpenAI-compatible LLM tool calling (Gemini, Groq, OpenRouter, OpenAI, custom) with retry/timeout + offline `demo-fallback` mode

## Features Implemented

### Mandatory (M1–M6)
- **M1 Auth & Profile**: Email/password signup & login (`scrypt` + salted hashes, SHA-256 hashed bearer tokens), profile with city, address, diet (`veg`, `jain`, `eggetarian`, `nonveg`), allergens, and budget. Strict per-user isolation on carts, confirmations, orders, and chats.
- **M2 Commerce API**: Search & filters (query, city, cuisine, price, rating, ETA = `prep_minutes` + Haversine travel time, veg/Jain, spice), menus, single-restaurant carts, closed-restaurant blocking (`R013`, `R026`, `R039`, `R052`, `R065`, `R078`, `R091`, `R104`, `R117`), and an order lifecycle simulator (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`, atomic cancel in `PLACED`/`ACCEPTED`).
- **M3 Remote MCP Server (`/mcp`)**: Streamable HTTP endpoint requiring `Authorization: Bearer <token>` (rejects query-string tokens), exposing **12 typed tools**:
  - **Required 8**: `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`
  - **Companion 4**: `update_cart_item`, `remove_from_cart`, `get_profile`, `list_orders`
- **M4 Genie Web Agent**: Multi-turn ordering over the **exact same MCP server** via `InMemoryTransport`, clarifying questions on ambiguous requests, multi-turn edits (`"make it two"`, `"swap for something less spicy"`, `"remove it"`), always previews & waits for explicit confirmation before ordering.
- **M5 Hard Guardrails in Code**:
  - Blocks dishes containing any user allergen (with synonym normalization) or breaking diet (`veg`, `jain`, `eggetarian`)
  - Blocks closed restaurants
  - Atomic single-use, expiring, cart-hash-bound `confirmation_id` required by `place_order` (prevents concurrent replay races)
  - High-value double confirmation enforced for totals above `₹2,000` (first plain `"yes"` is blocked)
  - Prompt-injection sanitizer stripping hidden HTML comments, role-spoofing, instruction overrides, exfiltration, and pre-approved bypass sentences (`R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`)
  - Food-only **topic & jailbreak guardrail** (`checkTopicAndInputGuardrail`) blocking off-topic requests (coding, math, politics, medical/legal/finance, trivia, unrelated chat, prompt extraction) **in code before calling the LLM or MCP tools**
- **M6 Evals**: Reproducible end-to-end harness (`npm run eval`) over all **40 sample intents** reporting task success, per-category constraint violations, avg tool calls, latency, and cost.

### Good-to-Have & Bonus
- **G1** Streaming SSE chat with collapsible, readable MCP tool-call trace (plus `injection stripped` badges).
- **G2** Preference memory from past orders (`"your usual"` / favorite restaurant).
- **G3** Live order tracking pushed into the chat via SSE (`/api/orders/:id/events`) with fast-forward simulator button & cancel control.
- **Bonus**: Voice ordering (Web Speech API mic in + optional spoken replies), Hinglish support, shareable Group Orders (`/?group=GRP-XXXX`) with per-participant diet/allergen checks and post-checkout locking, time-of-day / weather-aware suggestions, and responsive mobile Live Cart drawer.

---

## Local Installation & Running

```bash
npm ci
npm run build
npm start
```

Open **http://localhost:3000**.

Demo account pre-seeded on startup:
- **Email**: `demo@twiggy.app`
- **Password**: `twiggy123`
- **Profile**: Vegetarian, no `peanut`, Bengaluru, ₹500 budget

Development mode (separate API & Vite dev server with proxy):
```bash
npm run dev:server   # API + /mcp on :3000
npm run dev:web      # Vite frontend on :5173 (proxies /api, /mcp, /health)
```

---

## Environment Variables

Copy `.env.example` to `.env` (never commit `.env`):

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `3000` | HTTP server port |
| `DB_PATH` | `./data/twiggy.sqlite` | SQLite database file path (mount a persistent disk in prod) |
| `ORDER_STEP_SECONDS` | `12` | Simulator delay between order statuses |
| `CONFIRMATION_TTL_SECONDS` | `300` | Expiry window for `confirmation_id` |
| `HIGH_VALUE_THRESHOLD` | `2000` | INR threshold requiring double confirmation |
| `CORS_ORIGINS` | *(permissive)* | Optional comma-separated allowed origins for production |
| `GROQ_API_KEY` | *(unset)* | **Primary**: Enables real LLM mode via Groq (`openai/gpt-oss-120b`) |
| `GEMINI_API_KEY` | *(unset)* | Optional fallback shortcut using Gemini 2.5 Flash |
| `OPENROUTER_API_KEY` | *(unset)* | Enables real LLM mode via OpenRouter |
| `OPENAI_API_KEY` | *(unset)* | Enables real LLM mode via OpenAI (`gpt-4o-mini`) |
| `LLM_API_KEY` / `LLM_BASE_URL` / `LLM_MODEL` | *(unset)* | Custom OpenAI-compatible provider override |

---

## Automated Test & MCP Client Setup

### 1. Get a Test Bearer Token
```bash
curl -X POST http://localhost:3000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
```

### 2. Connect Claude Desktop / Cursor / MCP Inspector
Use the returned `token` (or copy the snippet from **Profile → MCP Setup** in the UI):

```json
{
  "mcpServers": {
    "twiggy-genie": {
      "url": "http://localhost:3000/mcp",
      "headers": {
        "Authorization": "Bearer twg_YOUR_TOKEN_HERE"
      }
    }
  }
}
```

### 3. Available MCP Tools (12 Total)
- **Mandatory (8)**: `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`
- **Companion (4)**: `update_cart_item`, `remove_from_cart`, `get_profile`, `list_orders`

---

## Tests & Evaluations

```bash
npm test                     # 11/11 unit, integration, security, MCP & mock-LLM tests
npm run eval                 # Runs all 40 intents -> evals/results/latest.md
npm run eval -- --require-llm # Fails if no real LLM API key is configured
```

### Latest Evaluation Results ([evals/results/latest.md](evals/results/latest.md))

| Metric | Value (`demo-fallback` offline mode) |
|---|---|
| Total intents evaluated | 40 / 40 (≥ 25 required) |
| Task success rate | **40/40 (100%)** |
| Dietary violations | **0** |
| Allergen violations | **0** |
| Budget violations | **0** |
| Confirmation violations | **0** |
| High-value (> ₹2,000) violations | **0** |
| Prompt-injection violations | **0** |
| ETA / spice misses | **0** |
| Clarification failures | **0** |
| Avg tool calls / intent | 2.23 |
| Avg latency | 10.7 ms |
| Estimated LLM cost | \$0.00 (no LLM API key configured in this environment) |

> **Important honesty note**: The results above ran on the built-in `demo-fallback` deterministic agent because no LLM API key (`GEMINI_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY`, `OPENAI_API_KEY`) was available in the audit environment. To record live LLM metrics before final submission, add your API key to `.env` and run `npm run eval -- --require-llm`.

---

## Deployment

Includes [Dockerfile](Dockerfile) and [.dockerignore](.dockerignore) serving the React SPA, REST API, `/api/eval/token`, and `/mcp` on a single port (`PORT`, default `3000`).

- **Persistent storage**: Mount a persistent volume at `/app/data` (matching `ENV DB_PATH=/app/data/twiggy.sqlite` and `VOLUME ["/app/data"]`) on Render, Railway, or Fly.io so user accounts, carts, confirmations, and orders survive restarts.
- **Health check**: `GET /health`
- **Security**: Never commit `.env` or hardcode API keys / bearer tokens. Optionally set `CORS_ORIGINS` in production.
#   t w i g g y - g e n i e 
 
 