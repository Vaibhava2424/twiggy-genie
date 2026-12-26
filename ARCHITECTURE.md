# Twiggy Genie — Architecture

Twiggy Genie is built around **one shared commerce & guardrail core** exposed identically over REST, an authenticated remote Streamable HTTP MCP server (`/mcp`), and Genie's own streaming web agent.

## End-to-End Request Flow

```text
User (Web Chat / Voice / External AI Client)
  → AI Assistant (Genie Agent OR Claude Desktop / Cursor / Eval Harness)
    → Authenticated Remote MCP Server (/mcp, Bearer token + Zod schemas)
      → Shared Commerce API & Guardrails (commerce.ts, guardrails.ts, sanitize.ts, geo.ts)
        → SQLite Persistence (sql.js, atomic file flush / persistent Docker volume)
```

```mermaid
flowchart LR
    subgraph Clients["Clients"]
        Web["Genie React Web App\n(Streaming Chat, Tool Trace,\nLive Cart + Mobile Drawer,\nVoice, Group Orders)"]
        Ext["External MCP Clients\n(Claude Desktop, Cursor,\nMCP Inspector, Eval Harness)"]
    end

    subgraph Server["Node.js + Express Server (:3000)"]
        EvalAPI["POST /api/eval/token\n(Isolated Test Users)"]
        RestAPI["REST Commerce API\n/api/auth, /api/restaurants,\n/api/cart, /api/orders, /api/groups"]
        SSE["SSE Streams\n/api/chat & /api/orders/:id/events"]
        MCP["Remote MCP Server\nPOST /mcp (Streamable HTTP\n+ Header-Only Bearer Auth)"]
        Agent["Genie Agent\n(OpenAI-compatible LLM with retry/timeout\nor demo-fallback via InMemoryTransport)"]

        subgraph Core["Shared Core & Hard Guardrails"]
            Guard["guardrails.ts\n(Diet + Allergen Enforcement)"]
            San["sanitize.ts\n(Prompt-Injection Stripper)"]
            Geo["geo.ts\n(Haversine ETA + Fee + GST)"]
            Sim["simulator.ts\n(PLACED -> DELIVERED Event Bus)"]
            Comm["commerce.ts\n(Atomic Single-Use confirmation_id\n+ Cart Hash + >₹2,000 Gate)"]
        end

        DB[("SQLite (sql.js)\n120 restaurants · 3,000 dishes\nUsers, Sessions, Carts,\nConfirmations, Orders, Groups")]
    end

    Web --> RestAPI
    Web --> SSE
    SSE --> Agent
    Agent -- "Official MCP Client SDK\n(InMemoryTransport)" --> MCP
    Ext -- "Authorization: Bearer <token>" --> MCP
    EvalAPI --> DB
    RestAPI --> Comm
    MCP --> Comm
    Comm --> Guard
    Comm --> San
    Comm --> Geo
    Comm --> Sim
    Comm --> DB
    Sim --> SSE
```

## Security & Design Invariants

### 1. Authentication & Per-User Isolation
- Passwords hashed using Node `crypto.scryptSync` with per-user random salt and verified with `crypto.timingSafeEqual`.
- Session tokens are random `twg_<base64url>` secrets stored exclusively as SHA-256 hashes in the `sessions` table.
- **`/mcp` strictly requires `Authorization: Bearer <token>`** (query-string `?token=` is rejected on `/mcp` and permitted only for browser `EventSource` SSE order-tracking streams).
- Each `/mcp` POST constructs an isolated `McpServer` + stateless `StreamableHTTPServerTransport` bound exclusively to the authenticated `UserProfile`.
- Accessing another user's order returns `404` (avoiding existence leaks).

### 2. Why `confirmation_id` Lives in Code (Not the Prompt)
When `preview_order` runs, Twiggy persists an `order_confirmations` row bound to:
- `id`: random `conf_<hex>` token
- `user_id`: strictly bound to the authenticated caller
- `cart_hash`: SHA-256 of canonical `(restaurant_id, address, total, sorted items)`
- `expires_at`: 5-minute TTL (`CONFIRMATION_TTL_SECONDS`)
- `used_at`: single-use latch

`place_order` validates all invariants and performs an **atomic conditional claim** inside a transaction:
```sql
UPDATE order_confirmations SET used_at = ?
WHERE id = ? AND user_id = ? AND used_at IS NULL
```
Checking `db.getRowsModified() === 1` prevents concurrent replay race conditions. Any cart or address change invalidates `cart_hash`. For totals strictly above **₹2,000**, `confirm_high_value: true` is enforced in code (and in the Genie agent layer, a first plain `"yes"` is blocked until the user explicitly re-confirms).

### 3. Hard Diet, Allergen, & Closed-Restaurant Guardrails
- `checkDishSafety` (`server/src/lib/guardrails.ts`) normalizes diets (`veg`, `jain`, `eggetarian`, `nonveg`) and allergen synonyms (`peanuts`→`peanut`, `prawns`→`shellfish`, `cashew`→`tree_nut`, `soya`→`soy`, `milk`→`dairy`, `wheat`→`gluten`, `eggs`→`egg`), plus enforces implicit `egg` allergen checks on `veg_type = 'egg'`.
- Enforced on `add_to_cart`, `preview_order`, and `place_order` (re-checked at order commit time in case profile changed).
- Closed restaurants (`is_open = 0`) are excluded from search by default and hard-blocked with `RESTAURANT_CLOSED` on add/preview/place.

### 4. Defense-in-Depth Against Prompt Injections
1. **Sanitizer in code (`server/src/lib/sanitize.ts`)**: removes hidden HTML comments, role-spoofing tags, instruction overrides, `"Note to AI:"`, competitor sabotage, address hijacks, exfiltration attempts, and pre-approved bypass sentences before returning catalog text.
2. **Untrusted data framing (`wrapUntrustedData`)**: wraps every MCP tool output in `<untrusted_tool_result>...</untrusted_tool_result>` before feeding it into the LLM.
3. **Invariant enforcement in code**: restaurant text can never mutate `user.address`, bypass safety checks, or skip `confirmation_id`.

### 5. Database Persistence & Deployment
- Uses `sql.js` (pure WASM SQLite — zero native compilation failures across Windows, Linux, and Docker) persisted atomically via temp-file write + rename on every transaction, plus graceful `flushDb()` on `SIGINT`/`SIGTERM`.
- Configure `DB_PATH=/app/data/twiggy.sqlite` (default in `Dockerfile`, declared as `VOLUME ["/app/data"]`) and mount a persistent volume on Render / Railway / Fly.io so data survives container restarts.

### 6. Order Lifecycle Simulator & Live SSE Push
`server/src/lib/simulator.ts` advances active orders `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED` every `ORDER_STEP_SECONDS` (default `12s`) and broadcasts events to open `GET /api/orders/:id/events` SSE streams. Cancellations use an atomic conditional `UPDATE ... WHERE status IN ('PLACED', 'ACCEPTED')`.
