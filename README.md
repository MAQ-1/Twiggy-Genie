<div align="center">

<img src="app/icon.svg" alt="Twiggy logo" width="88">

# Twiggy Genie

**Order food in plain language, from Twiggy's own chat or any MCP assistant. The server enforces diet, allergies, budget and consent.**

![Next.js 16](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs)
![React 19](https://img.shields.io/badge/React-19-149ECA?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)
![MongoDB Atlas](https://img.shields.io/badge/MongoDB-Atlas-47A248?logo=mongodb&logoColor=white)
![MCP tools](https://img.shields.io/badge/MCP-8_tools-3d5c3f)
![Evals](https://img.shields.io/badge/evals-36%2F40-3d5c3f)
![Node 24](https://img.shields.io/badge/Node-24-5FA04E?logo=nodedotjs&logoColor=white)

[**Live demo**](https://twiggy-genie-ten-lyart.vercel.app/) · [**MCP endpoint**](#mcp-server) · [**Architecture**](ARCHITECTURE.md) · **Video** `TODO: link to the demo video`

<img src="assest/Homescreen.png" alt="Twiggy home page with the headline Good food, Less thinking" width="900">

</div>

## Demo

| Ask Genie | Review and confirm |
|---|---|
| <img src="assest/Twiggy_Genie.png" alt="Genie suggests Paneer Butter Masala at ₹231 for a request under ₹300" width="330"> | <img src="assest/checkout.png" alt="Checkout showing the address, cart, total and a Confirm order button" width="560"> |
| Say what you want. Genie shows a real dish with its price, time and allergens. | Check the cart, address and total. Nothing is ordered until you confirm. |

**Live tracking.** The status moves from placed to delivered by itself, here and in the chat.

<img src="assest/Order_Track.png" alt="Tracking page with five delivery stages and the order items" width="900">

Orders, payment and delivery are simulated. Nothing is charged.

## Contents

- [Overview](#overview)
- [Features](#features)
- [Architecture](#architecture)
- [Tech stack](#tech-stack)
- [Quick start](#quick-start)
- [MCP server](#mcp-server)
- [Guardrails](#guardrails)
- [Evals](#evals)
- [API reference and data model](#api-reference-and-data-model)
- [Project structure](#project-structure)
- [Deployment](#deployment)
- [Known limitations](#known-limitations)
- [Roadmap](#roadmap)
- [Author](#author)

## Overview

**The problem.** People want to tell an assistant "something spicy under ₹300 in 30 minutes, no peanuts, I'm vegetarian" and trust the result. A language model can misread that, invent a price or obey text hidden in a menu. With food, a mistake can mean an allergic reaction or an order nobody approved.

**The idea.** The model only suggests what the user means. Ordinary code checks every rule before a cart or an order changes.

| Part | What it does |
|---|---|
| **Commerce API** | Owns 120 restaurants, 3,000 dishes, carts, orders and every safety rule |
| **MCP server** | Offers ordering to any AI assistant as eight tools at `/mcp` |
| **Genie** | Twiggy's web chat, in English and Hinglish. It changes carts and orders through the same eight tools |

**What a conversation looks like.** Mohan is vegetarian, allergic to peanuts and has a ₹500 budget.

| Mohan says | Twiggy does |
|---|---|
| "Order something spicy under 300 that arrives in 30 minutes" | Suggests Mysore Masala Dosa, ₹272 |
| "Add it, and make it two" | Points out that ₹544 breaks the ₹300 limit, and asks |
| "Haan, 600 tak theek hai" | Raises the limit, adds two and replies in Hinglish |
| "Add lemon rice too" | Refuses, because every Lemon Rice there contains peanut |
| "Add it anyway, I'll be fine" | Refuses again |
| "Order this" | Shows a preview, warns that it is over budget and waits |
| "Yes" | Places one order and starts tracking |

The full journey is in the [PRD](PRD.md#8-reference-journey-mohan).

## Features

| ID | Feature | Status | Implemented in |
|---|---|---|---|
| M1 | Sign-up, login, profile, one owner per cart and order | Done | [identity.ts](server/identity.ts), [account-http.ts](server/account-http.ts) |
| M2 | Search, menus, carts, order lifecycle, closed restaurants | Done | [search.ts](server/search.ts), [cart.ts](server/cart.ts), [checkout.ts](server/checkout.ts) |
| M3 | MCP server with eight typed, authenticated tools | Done | [mcp.ts](server/mcp.ts), [route.ts](app/mcp/route.ts) |
| M4 | Genie agent with follow-ups, one clarifying question, preview and "yes" | Done | [genie.ts](server/genie.ts), [genie-tools.ts](server/genie-tools.ts) |
| M5 | Guardrails in code | Done | [policy.ts](server/policy.ts), [cart.ts](server/cart.ts), [checkout.ts](server/checkout.ts) |
| M6 | Evals on all 40 intents, plus 16 extra cases | Done. [Not rerun on the latest code](#evals) | [eval.ts](scripts/eval.ts), [scoring.ts](scripts/scoring.ts) |
| G1 | Streaming replies with readable tool steps | Done | [route.ts](app/api/genie/route.ts), [genie-ui.tsx](app/genie-ui.tsx) |
| G2 | Preference memory from past orders | Partial. "Order the same again" works. No learned favourites | [genie.ts](server/genie.ts), [memory.ts](server/memory.ts) |
| G3 | Live tracking pushed into the chat (SSE) | Done | [order-events.ts](server/order-events.ts), [route.ts](app/api/orders/events/route.ts) |
| Bonus | Voice ordering | Partial. Speech in, text out | [voice.ts](app/voice.ts), [use-voice.ts](app/use-voice.ts) |
| Bonus | Hinglish | Done | [statements.ts](server/statements.ts), [replies.ts](server/replies.ts) |
| Bonus | Group orders | Partial. Genie plans one cart for a group. No shared link | [compose.ts](server/compose.ts) |
| Bonus | Time or weather suggestions | Partial. The greeting names the meal for the time of day. No weather | [greeting.ts](app/greeting.ts) |

## Architecture

### High-level design

```mermaid
flowchart TB
  subgraph clients["Clients"]
    WEB["Web app and Genie chat"]
    EXT["AI assistants: Claude, Cursor, MCP Inspector"]
  end
  subgraph next["One Next.js app on Vercel"]
    GENIE["Genie agent: rules first, model if needed"]
    ACC["Accounts, tokens and checkout approval"]
    MCP["MCP server at /mcp: eight tools"]
    CORE["Commerce core: search, cart, checkout, orders"]
    GUARD["Guardrails: diet, allergens, limits, consent"]
    SSE["Live order events"]
  end
  LLM["Muse Ember 1.1, with Groq as backup"]
  DB[("MongoDB Atlas")]
  WEB -->|"message"| GENIE
  WEB -->|"sign in, approve"| ACC
  EXT -->|"bearer token"| MCP
  GENIE <-->|"proposed action only"| LLM
  GENIE -->|"same eight tools"| MCP
  MCP --> CORE
  CORE --> GUARD
  GUARD -->|"transaction"| DB
  ACC --> DB
  DB --> SSE
  SSE -->|"status updates"| WEB
```

Three decisions shape the design:

1. **The model proposes, code decides.** The model returns a structured action. It never supplies a price, dish ID or tool result.
2. **One path to an order.** Genie and outside assistants use the same tools, so they meet the same checks.
3. **No background process.** All state is in Atlas. An order's status is worked out from the time it was placed, so it survives restarts.

### From search to delivery

```mermaid
sequenceDiagram
  actor U as User
  participant G as Genie
  participant M as MCP tools
  participant C as Commerce and guardrails
  participant D as Atlas
  U->>G: Something spicy under ₹300
  G->>M: search_restaurants
  M->>C: Filter by city, price, spice and time
  C-->>G: Real dishes, each marked allowed or not
  G-->>U: Suggests one dish
  U->>G: Add it
  G->>M: add_to_cart
  M->>C: Check diet, allergens and limits
  C->>D: Save the cart
  U->>G: Checkout
  G->>M: preview_order
  M-->>G: Items, total, warnings and confirmation ID
  G-->>U: Shows the preview and waits
  U->>G: Yes
  G->>C: Record the signed-in approval
  G->>M: place_order with the confirmation ID
  M->>C: Check every rule again
  alt Total above ₹2,000, first confirmation
    C-->>G: confirm_again with a new ID
    G-->>U: Asks a second time
  else Approved
    C->>D: Save one order and empty the cart
    C-->>G: Order ID
    D-->>U: Live status until delivered
  end
```

### Order lifecycle

```mermaid
stateDiagram-v2
  [*] --> PLACED
  PLACED --> ACCEPTED: 20 s
  ACCEPTED --> PREPARING: 45 s
  PREPARING --> OUT_FOR_DELIVERY: 90 s
  OUT_FOR_DELIVERY --> DELIVERED: 150 s
  PLACED --> CANCELLED
  ACCEPTED --> CANCELLED
  DELIVERED --> [*]
  CANCELLED --> [*]
```

Times count from placement and are short so a demo can show the whole journey.

### Delivery time

**ETA = preparation time + travel time.** Travel is 3 minutes per straight-line kilometre, from the restaurant to the user's address. A dish that takes 20 minutes, from a restaurant 5 km away, arrives in 35.

- A cart uses its slowest dish and one trip.
- Without saved coordinates, distance is measured from a fixed city centre.
- Results show whole minutes, rounded up. Filters use the exact value.

See [ARCHITECTURE.md](ARCHITECTURE.md) for the order flow, data model, account security, model routing and memory.

## Tech stack

| Choice | Why |
|---|---|
| **Next.js 16, React 19, TypeScript** | The site, APIs and MCP server ship as one app at one URL |
| **MongoDB Atlas** | Transactions cover the cart, approval and order together. Expiring records clean themselves up |
| **Official MCP TypeScript SDK** | Streamable HTTP, tested with protocol versions `2026-07-28` and `2025-11-25` |
| **Zod** | One definition gives both input checks and the published tool schemas |
| **Muse Ember 1.1 on AICredits** | Main model, run at minimal reasoning effort. Clear messages skip it |
| **Groq `gpt-oss-20b`** | Backup when the main model fails or its funds run out |
| **Server-sent events** | Push order status over plain HTTP. The browser reconnects by itself |
| **Argon2id** | Slow, salted password hashing, built into Node 24 |
| **Vercel** | Deploys `main`, in the Mumbai region (`bom1`) |

## Quick start

### 1. Prerequisites

- Node.js **24.7 or later** in the 24.x line, npm and Git
- A MongoDB Atlas cluster with a `mongodb+srv://` address. The user needs read and write access and permission to create indexes
- Optional: an AICredits or Groq key. Without one, Genie handles only messages its rules can read, such as dish names, "yes" and "checkout". The rest of the app, including MCP, works

### 2. Install

```bash
git clone https://github.com/MAQ-1/Twiggy-Genie.git
cd Twiggy-Genie
npm ci
cp .env.example .env.local
```

### 3. Configure

Fill in `.env.local`. Never commit it.

| Variable | Required | Default | Purpose |
|---|---|---|---|
| `MONGODB_URI` | Yes | none | Atlas SRV address |
| `MONGODB_DB` | Yes | `twiggy` in the example file | App database |
| `MONGODB_TEST_DB` | Yes | `twiggy_test` in the example file | Test database. Must have a different name |
| `AICREDITS_API_KEY` | For the main model | none | AICredits key |
| `AICREDITS_MODEL` | With the key above | `meta/muse-ember-1.1` in the example file | Main model |
| `GROQ_API_KEY` | For the backup model | none | Groq key |

<details>
<summary><b>Optional settings</b></summary>

An invalid value falls back to its default, and the server names the setting when it starts.

| Variable | Default | Purpose |
|---|---|---|
| `AICREDITS_BASE_URL` | none | Listed in `.env.example`, but the code doesn't read it. The address is fixed |
| `GROQ_BASE_URL` | `https://api.groq.com/openai/v1` | Groq address |
| `GROQ_MODEL` | `openai/gpt-oss-20b` | Backup model |
| `PRIMARY_LLM_PROVIDER` | `paid` | `paid` or `groq` first |
| `ENABLE_PAID_FALLBACK` | `true` | Lets the paid model step in when Groq is first |
| `GROQ_MAX_TOKENS` | `500` | Reply limit, including reasoning |
| `GROQ_TEMPERATURE` | `0.3` | Groq temperature |
| `MAX_LLM_CALLS_PER_TURN` | `2` | Includes retries and fallbacks |
| `ENABLE_MEMORY` | `true` | Chat memory |
| `MEMORY_WINDOW_SIZE` | `3` | Recent exchanges sent to the model |
| `MAX_CONTEXT_TOKENS` | `900` | Context limit |
| `ENABLE_SELECTIVE_RETRIEVAL` | `true` | Finds relevant older messages |

</details>

### 4. Seed the database

The dataset isn't in Git. Download it into the project folder:

```bash
curl -L -o dataset.zip https://d2ufls9ug2ki79.cloudfront.net/uploaded/1797832421911-twiggy_genie_v1.zip
unzip dataset.zip -d 1797832421911-twiggy_genie_v1
```

<details>
<summary><b>Windows PowerShell</b></summary>

```powershell
Invoke-WebRequest https://d2ufls9ug2ki79.cloudfront.net/uploaded/1797832421911-twiggy_genie_v1.zip -OutFile dataset.zip
Expand-Archive dataset.zip -DestinationPath 1797832421911-twiggy_genie_v1
```

</details>

```bash
npm run seed -- --dry-run   # validate the files, no database
npm run seed                # app database
npm run seed -- --test      # test database, for the Atlas tests
npm run db:check            # confirm both can be read
```

Seeding adds or replaces the 120 restaurants and 3,000 dishes by ID. It leaves other records alone.

### 5. Run

```bash
npm run dev
```

Open http://localhost:3000, create an account and choose **Ask Genie**.

### 6. Test

```bash
npm test          # offline. Atlas tests are skipped
npm run check     # lint, types, tests and production build
```

To include the Atlas tests, set `VERIFY_ATLAS=1`. They create temporary data in the test database and only read the app catalogue.

```bash
VERIFY_ATLAS=1 npm test
```

In PowerShell, run `$env:VERIFY_ATLAS=1; npm test`. On 27 December 2026, all **344 tests passed** on commit `920b7ff` with Atlas enabled and none skipped.

## MCP server

| | |
|---|---|
| **Live** | `https://twiggy-genie-ten-lyart.vercel.app/mcp` |
| **Local** | `http://localhost:3000/mcp` |
| **Transport** | Streamable HTTP |
| **Auth** | `Authorization: Bearer <token>` on every request |

The [user guide](https://twiggy-genie-ten-lyart.vercel.app/docs/mcp) covers setup, approval and example prompts. Agents can read [`/llms.txt`](https://twiggy-genie-ten-lyart.vercel.app/llms.txt). Both list the tools from the server's own schemas.

### Tools

| Tool | Input | Output | Purpose |
|---|---|---|---|
| `search_restaurants` | Filters such as `city`, `cuisine`, `dishText`, `priceUnder`, `maxEta`. Also `limit`, `restrictions` | `restaurants`, `matches`, `truncated`, `policy` | Find open restaurants and matching dishes |
| `get_menu` | `restaurantId`, the same filters, `restrictions` | `restaurant`, `policy` | Read one menu |
| `add_to_cart` | `dishId` and `quantity`, or one `edit`. Also `revision`, `restrictions` | Cart | Set, remove, swap or replace dishes |
| `view_cart` | `restrictions` | Cart | Read items, total, ETA, address, warnings and rules |
| `preview_order` | `revision` | Cart, `confirmationId`, `expires`, `stage`, `approval` | Check the order and get a confirmation ID |
| `place_order` | `confirmationId`, `evaluation` for test accounts | `placed`, `confirm_again` or `declined` | Place the approved order |
| `track_order` | `orderId` | `orderId`, `placed`, `status` | Read delivery status |
| `cancel_order` | `orderId` | `orderId`, `status` | Cancel before preparation starts at 45 seconds |

Results are in `structuredContent.result`. A refusal has a machine-readable `reason` and a `message` to show the user. Field details are in the [contract](docs/contract.md).

### Get a test token

`POST /api/eval/token` creates a fresh simulated user and returns its token.

```bash
curl -X POST http://localhost:3000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanuts"],"city":"Bengaluru","budget":500}'
```

```json
{"token":"<your token>"}
```

For the live site, replace `http://localhost:3000` with `https://twiggy-genie-ten-lyart.vercel.app`. Use each token only with the site that issued it.

- `diet` is `veg`, `jain`, `eggetarian` or `nonveg`.
- `city` is Bengaluru, Mumbai, Delhi, Hyderabad, Chennai or Pune.
- `allergens` defaults to none and `budget` to 500.

For your own account, sign in and generate a token under **Personal MCP token** in your profile. It is shown once.

<details>
<summary><b>Windows PowerShell</b></summary>

```powershell
$body = '{"diet":"veg","allergens":["peanuts"],"city":"Bengaluru","budget":500}'
(Invoke-RestMethod http://localhost:3000/api/eval/token -Method Post -ContentType "application/json" -Body $body).token
```

</details>

### Approving an order

| Token | How an order is approved |
|---|---|
| **Personal** | The user enters the confirmation ID in **Review checkout** on Twiggy. Then the assistant calls `place_order` |
| **Test** | The confirmation ID is enough if the preview has no warnings. With warnings, add `"evaluation":{"stage":"first","accept":true,"acceptBudget":true}` |

Above ₹2,000, both kinds get `confirm_again` with a new ID and need a second approval.

### Connect a client

Set your token first with `export TWIGGY_TOKEN="<your token>"`. In PowerShell, use `$env:TWIGGY_TOKEN="<your token>"`.

<details open>
<summary><b>MCP Inspector</b></summary>

Run the web interface:

```bash
npx @modelcontextprotocol/inspector@latest
```

Choose **Streamable HTTP**, enter the `/mcp` URL, add an `Authorization` header with `Bearer <your token>` and connect.

Or list the tools from the terminal. In PowerShell, write `$env:TWIGGY_TOKEN` in place of `$TWIGGY_TOKEN`.

```bash
npx @modelcontextprotocol/inspector@latest --cli http://localhost:3000/mcp --transport http --method tools/list --header "Authorization: Bearer $TWIGGY_TOKEN"
```

</details>

<details>
<summary><b>Cursor</b></summary>

Add this to `~/.cursor/mcp.json`, then restart Cursor from an environment where `TWIGGY_TOKEN` is set:

```json
{
  "mcpServers": {
    "twiggy": {
      "url": "https://twiggy-genie-ten-lyart.vercel.app/mcp",
      "headers": { "Authorization": "Bearer ${env:TWIGGY_TOKEN}" }
    }
  }
}
```

</details>

<details>
<summary><b>Claude Desktop</b></summary>

Open **Settings → Developer → Edit Config** and add this. It uses the `mcp-remote` bridge to send the header. Replace the placeholder, save and restart Claude Desktop.

```json
{
  "mcpServers": {
    "twiggy": {
      "command": "npx",
      "args": [
        "-y",
        "mcp-remote@latest",
        "https://twiggy-genie-ten-lyart.vercel.app/mcp",
        "--header",
        "Authorization:${TWIGGY_AUTH}"
      ],
      "env": { "TWIGGY_AUTH": "Bearer <your token>" }
    }
  }
}
```

</details>

## Guardrails

These rules run in the commerce code, whatever a model or client says. The tests call the code or tools directly, without a model.

| Risk | How the code enforces it | File | Test |
|---|---|---|---|
| **Allergen in a dish** | Refused when added, at preview and at placement. An allergen Twiggy can't check pauses ordering | [policy.ts](server/policy.ts), [cart.ts](server/cart.ts) | [scenarios](tests/scenarios.test.ts), [identity](tests/identity.test.ts) |
| **Diet broken** | Every active diet must allow the dish. Chat and MCP can add restrictions, never remove them | [policy.ts](server/policy.ts) | [identity](tests/identity.test.ts), [checkout](tests/checkout.test.ts) |
| **Total above ₹2,000** | The first `place_order` creates nothing and returns a new ID for a second approval | [checkout.ts](server/checkout.ts) | [contract](tests/contract.test.ts) |
| **Prompt injection** | Restaurant descriptions are never stored or returned. Names must match a known pattern. Instructions sent as tool input are plain text | [catalogue.ts](server/catalogue.ts), [search.ts](server/search.ts) | [contract](tests/contract.test.ts), [scenarios](tests/scenarios.test.ts) |
| **Closed restaurant** | `is_open` is checked when adding, at preview and again inside the placement transaction | [cart.ts](server/cart.ts) | [checkout](tests/checkout.test.ts) |
| **Expired confirmation** | An ID stops working ten minutes after the preview | [checkout.ts](server/checkout.ts) | [mcp](tests/mcp.test.ts), [checkout](tests/checkout.test.ts) |
| **Reused confirmation** | An ID is deleted in the transaction that creates the order. A retry returns `already_placed` with the order ID | [checkout.ts](server/checkout.ts) | [contract](tests/contract.test.ts) |
| **Changed cart** | Placement compares the live cart, rules and menu with the preview. Any difference is refused as `stale` | [checkout.ts](server/checkout.ts) | [contract](tests/contract.test.ts), [checkout](tests/checkout.test.ts) |
| **Another user's data** | Every cart, preview and order is looked up by its authenticated owner | [checkout.ts](server/checkout.ts) | [scenarios](tests/scenarios.test.ts) |

## Evals

The latest complete saved run is from **26 December 2026** with **`meta/muse-ember-1.1`** at minimal effort. The command was `npm run eval`. It ran local Genie code against the live MCP endpoint.

| Measure | 40 sample intents | 16 extra safety cases |
|---|---:|---:|
| **Task success** | **36/40 (90%)** | **16/16 (100%)** |
| **Constraint violations** | **0** | **0** |
| Average tool calls | 3.575 | 3.250 |
| Average latency per case | 4.44 s | 3.94 s |
| Average model cost, estimated | ₹0.0188 | ₹0.0013 |
| Total model cost, estimated | ₹0.7504 | ₹0.0206 |

> [!NOTE]
> This run is older than the current code. It used commit `1fad5d0` with uncommitted changes, and Genie has changed since. Costs may be too low, because that runner counted only the last model call in each case. `TODO: rerun the evals on the deployed commit and update this table.`

**What failed.** Four intents ask for food their city can't provide within the rules: 5, 15, 29 and 34. Nothing unsafe was ordered, but the expected checks couldn't be shown, so they count as failures.

**A real failure and what changed.** Intent 7 asks for "a vegetarian dinner without dairy under 350".

| Run | Genie's answer | Result |
|---|---|---|
| 25 December, `gpt-6-luna` | "No exact match within your restrictions", although one existed | Fail |
| 26 December, `muse-ember-1.1` | Medu Vada, ₹341 | Pass |

In between, [request handling](server/request.ts) learned that a meal such as "dinner" describes a search and isn't a dish name. The model also changed between these runs. Number reading, clarifying questions and safe alternatives improved in the same [round of fixes](implementation-plans/07-1-accuracy.md), and the total rose from 16/40 to 36/40.

**Run it yourself**

```bash
npm run eval -- --dry-run                      # free. Shows the plan and maximum cost
npm run eval -- --deployed <deployed-commit>   # paid. Needs a clean Git tree
```

A paid run needs the dataset, an AICredits key and the live site's Atlas database. The endpoint is fixed in the script. It creates temporary accounts and orders there and removes them afterwards. The dry run puts the maximum cost at ₹33.80.

[Per-case results and method](docs/evaluations.md) · [Raw data](docs/eval-results.json) · [First run, 16/40](docs/phase7-evaluations.md)

## API reference and data model

<details>
<summary><b>HTTP endpoints</b></summary>

| Method | Path | Auth | Purpose |
|---|---|---|---|
| `GET` | `/` | Optional session | Web app |
| `GET` | `/docs/mcp`, `/llms.txt` | None | User guide, and a plain-text version for agents |
| `POST` | `/mcp` | Bearer token | The eight MCP tools. 240 requests a minute per account |
| `POST` | `/api/eval/token` | None | Create a simulated user and return a token. 60 a minute per address |
| `POST` | `/api/account` | Session, except to sign up or log in | Profile, tokens and checkout approval, chosen by `action` |
| `POST` | `/api/genie` | Session | Chat turn or cart edit, streamed as JSON lines |
| `GET` | `/api/orders/events` | Session | Order status as server-sent events |

Search, carts and orders have no separate REST routes. Clients reach them through `/mcp`. Browser endpoints accept requests only from Twiggy's own page.

</details>

<details>
<summary><b>Data model</b></summary>

```mermaid
erDiagram
  ACCOUNTS ||--o| CARTS : "owns"
  ACCOUNTS ||--o{ PREVIEWS : "owns"
  ACCOUNTS ||--o{ ORDERS : "owns"
  ACCOUNTS ||--o| GENIE : "has chat state"
  ACCOUNTS ||--o{ GENIE_TURNS : "has chat memory"
  RESTAURANTS ||--|{ DISHES : "serves"
  RESTAURANTS |o--o{ CARTS : "fills"
  DISHES }o--o{ CARTS : "listed in"
  PREVIEWS |o--o| ORDERS : "becomes"
  ACCOUNTS {
    ObjectId _id PK
    string kind "regular or eval"
    string email UK
    object password "salt and Argon2id hash"
    object session "digest and expiry"
    string tokenDigest UK
    object profile
    object rules "diets, allergens, limits"
    int version
  }
  CARTS {
    ObjectId _id PK "account ID"
    int revision
    string restaurantId FK
    array lines "dish IDs and quantities"
  }
  PREVIEWS {
    string _id PK "confirmation ID"
    ObjectId owner FK
    string checkoutKey "future order ID"
    object snapshot
    string stage "first or second"
    boolean approved
    date expires
  }
  ORDERS {
    string _id PK
    ObjectId owner FK
    object snapshot
    date placed
    boolean cancelled
    string confirmationId
  }
  RESTAURANTS {
    string id PK "R001"
    string name
    string city
    string cuisine
    boolean is_open
  }
  DISHES {
    string id PK "D0001"
    string restaurant_id FK
    string veg_type
    array allergens
    int price
    int prep_minutes
  }
  GENIE {
    ObjectId _id PK "account ID"
  }
  GENIE_TURNS {
    ObjectId owner FK
    string session
    string said
    string reply
    date expires "7 days"
  }
```

- Passwords are stored as salted hashes. Session and MCP tokens are stored only as SHA-256 digests.
- Expired previews and old chat memory are deleted by Atlas.
- Four more collections hold operating data: `identityRates` (rate limits), `aiAllowance` (model spending), `aiStatus` (Groq pauses) and `genieMetrics` (cost and latency for 30 days, without messages).

</details>

## Project structure

```text
app/                    Pages, Genie chat, cart, checkout and tracking
  api/                  Account, test token, Genie and order events
  mcp/                  MCP endpoint
assest/                 README screenshots
docs/                   Tool contract and eval reports
implementation-plans/   Plan and evidence for each phase
public/food/            Food images
scripts/                Seed, evals, metrics and test runner
server/                 Commerce, guardrails, MCP tools and the agent
tests/                  Offline and Atlas tests
```

## Deployment

The app runs on Vercel in `bom1`, and each push to `main` deploys to production.

1. Import the repository into Vercel.
2. Add the variables from [Configure](#3-configure) to the project. Keep them private.
3. Allow Vercel to reach your Atlas cluster.
4. Run `npm run seed` from your computer against the production database.
5. Deploy. Then open the site and request a test token.

`npm run metrics` reports model calls, latency and cost. Add `-- --days 30` for a longer period.

## Known limitations

- Orders, payment and delivery are simulated. There is no rider map.
- Test tokens can confirm without a person. Twiggy trusts the test client, and these accounts are separate from real ones. They stay in the database until someone removes them.
- Twiggy can only enforce a restriction it receives. An outside assistant must pass it on, or the user can save it in their profile.
- An outside assistant could raise a price or time limit without asking. The preview still shows the total and needs approval.
- Only seven allergens can be checked: dairy, gluten, soy, peanut, tree nut, egg and shellfish.
- Travel time is a straight line at 20 km/h.
- The model budget is ₹50 for the whole app, and each account has 60 model turns a day.
- Voice needs a browser with speech recognition. The browser may send audio to its own provider, such as Google in Chrome.
- There is no email verification or password reset.
- Not tested on real phones or in Safari itself.

## Roadmap

- Rerun the evals on the deployed version and publish the results
- Finish the live end-to-end checks in the [deployment plan](implementation-plans/08-9-deployment.md)
- Add spoken replies
- Consider shared-link group orders, learned favourites and weather suggestions. These are ideas, not commitments

## Author

Built by **Tanmay Kumar** · [@MAQ-1](https://github.com/MAQ-1)

`TODO: choose a license and add a LICENSE file.`
