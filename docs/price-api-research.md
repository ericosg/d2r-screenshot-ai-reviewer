# D2R Price Lookup API Research

Last updated: 2026-03-05

## Goal
Add read-only price lookup MCP tools to answer "what is item X going for on non-ladder softcore?"

---

## Platform Analysis

### Tier 1: Traderie (BEST OPTION)

**URL**: traderie.com/diablo2resurrected

Undocumented REST API at `https://traderie.com/api/diablo2resurrected/`.

**Key endpoints:**

| Endpoint | Method | Parameters | Notes |
|----------|--------|------------|-------|
| `/listings` | GET | `selling`, `auction`, `page`, `completed` (all/false), `active`, `id` | Returns JSON, 50/page |
| `/users` | GET | `username` | Returns user id, username |

**Filtering via URL params:**
- `prop_Platform=PC`
- `prop_Mode=softcore`
- `prop_Ladder=false`
- `prop_Rarity=normal`
- `prop_399Min`, `prop_402Min` (numeric affix filters)

**Auth**: Requires `authorization` header (bearer token). No anonymous access. Need to log in to get token. **This is the blocker — getting/refreshing the auth token programmatically is unresolved.**

**Data format**: JSON. Listings include `id`, `updated_at`, `prices` (array with quantity/name/group), `properties` (array), `make_offer` (bool).

**Reference implementation**: [traderie-bot](https://github.com/ImanolBarba/traderie-bot) (Python) — reverse-engineered API client.

**QoL browser extension**: [Traderie-Search-QOL](https://github.com/33OPX/Traderie-Search-QOL) — documents URL param filtering.

---

### Tier 2: D2Trader.net

**URL**: d2trader.net

Shows prices in both **runes** and **d2jsp forum gold (FG)**, updated daily. Built on Next.js (static export).

**API status**: No documented API. Likely has discoverable routes under `/_next/data/`. Would need network tab inspection to find data-fetching endpoints.

**Data source**: Appears to be aggregated from d2jsp trading activity.

---

### Tier 3: diablo2.io

**URL**: diablo2.io

Richest price check dataset (all completed trades since D2R launch). **No price API.**

**Only available API**: DClone tracker (we already use this):
- Endpoint: `https://diablo2.io/dclone_api.php`
- Params: `region` (1-3), `ladder` (1-2), `hc` (1-2)
- Rate limit: 60s between requests
- Attribution required: "Data courtesy of diablo2.io"

Price check tool at `diablo2.io/pricecheck.php?item=<id>` is server-rendered HTML, no JSON.

---

### Tier 4: Other Sources

| Platform | Status | Notes |
|----------|--------|-------|
| **diablo-2.net** | Public API (item stats only, NOT prices) | Endpoint: `https://www.diablo-2.net/api/`, Key: `b3dae14a34bb0c0bae3e965e7399e16205f14b7e07604fca76`, 1000 req/day |
| **d2jsp** | No API, hostile to bots | FG is the universal currency but site returns 403 to automated requests |
| **Maxroll.gg** | No API | Editorial tier lists, not market prices |
| **PureDiablo** | No API | Manual price ranges in CMS |
| **DiabloDex** | Overwolf app, closed | Would need to inspect Overwolf traffic |

---

## Suggested Architecture

Based on [poe2scout-mcp](https://github.com/vanzan01/poe2scout-mcp) pattern:

```
MCP Tools:
  price_check(item_name, mode="softcore", ladder=false)
  get_listings(item_name, completed=true)
  rune_value(rune_name)

Data flow:
  Traderie API → SQLite cache → MCP tool response

Caching:
  - Completed trades: cache for 24h (prices stable in D2R)
  - Active listings: cache for 1h
  - Item stats: cache indefinitely (from diablo-2.net)

Fallback:
  - Static price table for common items (from PureDiablo/community guides)
  - Rune value ladder (hardcoded, well-known)
```

### Auth Problem (UNRESOLVED)

Traderie requires a bearer token from logging in. Options to investigate:
1. Browser cookie extraction (log in via browser, extract token)
2. OAuth flow if Traderie supports it (e.g., Discord OAuth?)
3. Headless browser login (Puppeteer/Playwright)
4. Manual token paste in .env (works but tokens expire)

---

## Existing Code/Libraries

- **No existing npm/Python packages** for D2R price data
- [traderie-bot](https://github.com/ImanolBarba/traderie-bot) — Python Traderie client (best reference)
- [d2r-api](https://github.com/micheljung/d2r-api) — GraphQL for D2R game data (items/runes, not prices)
- [d2data](https://github.com/blizzhackers/d2data) — D2R 3.0 JSON game data files

---

## TODO
- [ ] Solve Traderie auth token acquisition
- [ ] Inspect D2Trader.net network traffic for hidden API routes
- [ ] Build MCP tools once data source is accessible
- [ ] Add static fallback price table for common items
