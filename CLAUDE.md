# D2R MCP Server & Auto-Review Bot

Automated screenshot review pipeline for Diablo II: Resurrected.

## Game Context
- **D2R Patch 3.0** — Reign of the Warlock (RotW) expansion, released Feb 11 2026
- **New class**: Warlock (Demonic Binding / Arts of Chaos / Eldritch Weapons skill trees)
- **New item type**: Grimoires (Warlock-only offhand books, Normal/Exceptional/Elite tiers)
- **Daggers** now roll Warlock staff mods (+1-3 random Warlock skills)
- **New runewords**: Coven (3os helm), Void (dagger), Ritual (dagger), Authority (armor), Vigilance (shield/grimoire)
- **New uniques**: Hellwarden's Will, Sling Ring, Opalvein, Dreadfang, Bloodpact Shard, Wraithstep
- **New sets**: Bane's Garments (5pc Warlock), Horazon's Splendor (5pc all-class)
- **New endgame**: Colossal Ancients uber encounter (5 statues from terrorized act bosses)
- **QoL**: Loot filters, stackable gem/rune stash tabs, choosable terror zones (30min rotation)

## User's Characters
- **Necromancer** (summoner/poison/bone)
- **Barbarian** (WW/frenzy/BO support)
- Does NOT play Warlock — Warlock items are trade candidates, not keep
- Plays **non-ladder softcore** PC. Spell out "non-ladder", don't abbreviate.

## Architecture
- `src/index.js` — MCP server (list/get screenshots, item DB CRUD, dclone status)
- `src/watcher.js` — File watcher: ALL .png files, compresses, spawns `claude -p`, moves files
- `src/prompt.js` — Shared review prompt with non-ladder trade value tiers (including RotW items)
- `src/log.js` — Pretty colored console output (ANSI box-drawing) + dual-write to watcher.log
- `src/compress.js` — PNG to JPEG 60% via sharp
- `src/notify.js` — ntfy.sh push notifications (plain text titles, no emoji in HTTP headers)
- `src/config.js` — .env loader
- `batch-review.js` — One-off batch processing (handles both .png and .jpg)
- `data/items.json` — Persistent item database
- `data/state.json` — Watcher state

## MCP Servers
- **d2r** (local stdio): get_screenshot, update_item, get_item_database, list_d2r_screenshots, get_dclone_status
- **traderie** (remote SSE at 192.168.0.120:3099): search_listings, get_item_price_history, get_listing_details, get_my_listings, create_listing, refresh_listing

## Item Quality — Read the Color
Quality is determined by the item NAME COLOR in the tooltip:
- **White** = Normal / Superior (white text)
- **Gray** = Socketed normal base (gray text)
- **Blue** = Magic
- **Yellow** = Rare
- **Green** = Set
- **Gold/Orange** = Unique
Do NOT guess quality from affixes — read the name color from the screenshot.

## Item Base Tiers — Normal vs Exceptional vs Elite
This matters hugely for value. Only ELITE bases are worth trading as runeword bases.
- **Normal** (low): Crystal Sword, Broad Sword, Gothic Plate, Kite Shield, War Scythe, Poleaxe, Short Battle Bow, Balanced Knife
- **Exceptional** (mid): Dimensional Blade, Mesh Armor, Dragon Shield, Battle Scythe, Grim Scythe, Cinquedeas
- **Elite** (high): Phase Blade, Berserker Axe, Colossus Blade, Archon Plate, Dusk Shroud, Monarch, Thresher, Cryptic Axe, Giant Thresher, Colossus Voulge, Suwayyah, Runic Talons, Fanged Knife
IMPORTANT: Dimensional Blade is EXCEPTIONAL, not Elite. Phase Blade is the Elite version of Crystal Sword.

## Non-Ladder Softcore Trade Values (March 2026)
Economy is flooded. Minimum trade threshold: ~Lem (3-5 pgems).

### Confirmed Traderie prices (non-ladder softcore PC):
- Shako: ~Ist (Um for basic rolls)
- Rattlecage: ~Ist (25% Crushing Blow merc armor, high demand)
- Raven Frost: ~Um
- Dwarf Star: 2-4 pgems / Lem (borderline)
- 4os Crystal Sword (Spirit base): Lem-Mal (Superior = premium)
- Venom Ward: ~1 pammy (low end)
- Battlebranch: no real demand (1 stale listing)

### VENDOR (worthless):
- ALL Normal-difficulty sets (Angelic, Arctic, Arcanna, Berserker, Cathan, Death, Hsarus, Infernal, Iratha, Isenhart, Milabrega, Sigon, Tancred, Vidala)
- Low-level uniques (req lvl < 40) unless specifically known to have demand
- Shoppable charge items: Teleport staves (Ormus), Lower Resist wands (Akara/Drognan), Life Tap wands
- Bows and crossbows (low-level or normal-tier)
- Magic/rare items with no +skills or weak affixes
- Non-elite bases (Normal and Exceptional tier)

### TRADE (Lem+):
- Elite uniques: Shako, Oculus, Vipermagi, Skullder's, War Traveler, Gore Rider, Sandstorm Trek
- Jewelry: Raven Frost, Mara's, Highlord's, good rare rings (dual leech, FCR+res)
- Melee: Dracul's, Verdungo's, String of Ears, Thundergod's, Guillaume's, Rattlecage
- Sets: Tal Rasha ammy/armor, IK armor, Nat's boots, Aldur's boots, Trang pieces
- Charms: class skill GCs (incl Warlock), 7MF SCs, 11res SCs, 20life SCs
- Bases: 4os Monarch, eth elite polearms, eth elite armors, superior elite weapons
- RotW: Hellwarden's Will, Sling Ring, Opalvein, Horazon's/Bane's set pieces, elite grimoires, +Warlock daggers

### KEEP (for Necro or Barb):
- +3 key skill necro heads (Poison Nova, Bone Spear, Decrepify)
- Rare barb helms with 3+ BO AND good mods AND sockets
- GG class-specific gear for summoner/poison necro or WW/frenzy barb

## Traderie Price Checking
- ALWAYS filter for **non-ladder** (Ladder: false) when reviewing search results
- Ladder and non-ladder prices differ significantly (ladder often higher)
- Use get_item_price_history for quick checks, search_listings to see actual non-ladder listings
- Skip price checks on clearly worthless items (Normal sets, low bows, magic items with no skills)

## Screenshot Context
- Screenshots come from Windows Game Bar (any window name, not just "Diablo II")
- Some screenshots show vendor/shop UI (NPC name at top, "Sell value" line) — user may be browsing to buy OR selling
- Some screenshots show inventory only — no shop
- Only mention a shop NPC if you actually SEE the NPC name in the screenshot. Do NOT hallucinate or guess.
- Evaluate every item on its own merits regardless of context

## Output Format
Return a JSON array with {title, description, action, traderie_checked, tip} per item.
- action: keep/vendor/trade/unsure/other
- traderie_checked: true if you checked Traderie, false if skipped
- tip: short educational note (what elite version is, what makes a GG roll, what to look for)

## Known Issues & Lessons Learned
- Claude sometimes returns **bold** markdown — parser strips all `*` before matching
- Output format: JSON array `[{title, description, action}]` with three-tier fallback parser (JSON, legacy ITEM format, prose)
- HTTP headers can't contain emoji (ByteString error) — use plain text in ntfy Title
- Watcher watches ALL .png files (not .jpg) to avoid duplicate processing after compression
- MCP isD2RScreenshot accepts any .png/.jpg (not just "Diablo II" prefix)
- Dimensional Blade was previously misidentified as "elite" — it is Exceptional
- Loath Impaler (yellow name = rare) was previously called "magic" — always read name color
- Rattlecage was previously vendored but is actually worth ~Ist on non-ladder (25% CB merc armor)
- Fara's shop was hallucinated on inventory-only screenshots — only mention NPCs you see
- "No value for trade" was previously parsed as "trade" by prose fallback — vendor keywords now checked first

## Technical Notes
- Uses `cross-spawn` for Windows argument quoting with `claude -p`
- `claude -p` flags: --mcp-config, --dangerously-skip-permissions, --no-session-persistence, --allowedTools
- Must set `CLAUDECODE=''` in spawn env for nested sessions
- Chokidar v4 watches directory with depth:0, filters .png in handler
