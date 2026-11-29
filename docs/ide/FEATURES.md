# TM1 IDE — Features

Everything the IDE does, editor by editor, with screenshots.

← [Back to README](../../README.md)

---

## Feature list

Every feature in one numbered list.

## Editors

1. **Rules Editor** — Monaco editor with TM1 syntax highlighting, live validation (CheckRules) plus static analysis (argument counts, keywords), Check Now, formatter, folding and regions.
2. **TI Editor** — Prolog / Metadata / Data / Epilog tabs, parameter and datasource editors, CSV upload to the server, run with output log, inline TM1 error log, IF/WHILE block checks.
3. **TI Debugger** — breakpoints in any section, variable capture, watch panel, section-by-section run.
4. **Dimension Editor** — hierarchy tree with CRUD, attribute grid, element search, bulk CSV import, attribute columns that drag wider (widths remembered), one-click String → Alias, Format picker.
5. **Alternate Hierarchies** — "+ Hierarchy → From an attribute" builds one plus the TI process that keeps it in step; each gets its own Default subset.
6. **Subset Editor** — MDX code view and visual element tree, static or MDX save, MDX preview.
7. **View Editor** — native and MDX views, grid with writeback, refreshes when the cube's rules are saved, feeders check; a dimension can use an Alternate Hierarchy.
8. **Pivot drill-down** (View Editor and Lenses) — open any total even beyond the query, heading right-click menu (expand, collapse, leaves only, keep only), Freeze top.
9. **Guided MDX Builder** — axis-by-axis view builder, subset filter builder, ad-hoc MDX editor with result grid.
10. **Chore Editor** — schedules, steps, activate / deactivate.
11. **Cube Editor** — create and delete cubes, assign dimensions.
12. **SQL Editor** — SQL Server, PostgreSQL, MySQL, SQLite; schema browser, saved queries, post as a TI datasource.
13. **Period Builder** — wizard for a time dimension with computed attributes, three generated TI processes and subsets.

## Understanding the model

14. **Cube Map** — graph of every cube and how data moves (rule references, feeders, TI writes); run-sequence playback, transitive dependency highlight, keeps its place per tab.
15. **Rule Lens** — a cube's rules read by measure: what each rule writes, reads and feeds.
16. **Data sources** — every TI writer, reader and copy process for a cube, in the Rules editor.
17. **Process summaries and runbooks** — plain-English "what does this process do", and phased reviews of a model update.
18. **Cell Trace** — right-click → Trace: the rule chain behind a value with live values, drill-down and breadcrumb.
19. **Used In** — impact analysis: TI processes and PAW books (PAW only) that reference a cube or view.
20. **Transaction Log** — who changed what and when, for a cube or a single cell.
21. **Cross-Object Search** (Ctrl+Shift+F) — full-text search across all rules and TI code.

## Testing and governance

22. **Assertions** — the model's known-right answers, stored in TM1, checked after every build and deploy.
23. **Change Sets** — every save tracked; change logs grouped by action; open any changed object.
24. **Deploy through TM1 Git** (preview) — one change set per release, in order: test → close → build release → review → approve → deploy → verify, with drift checks.
25. **Phantom change sets** — a closed set whose touched objects no longer exist is hidden automatically as history only; it owns nothing and cannot be committed or released. No manual mark.
26. **Catch-up release** — admin-only, once: Deploy → Catch up a server; bring a target level with DEV in one reviewed release when its history predates change sets. Includes a reviewed target-only delete list, recorded in the approval and deploy log.
27. **Covered sets** — after a clean catch-up, the older sets it carried count as released; open sets stay in play.
28. **Deploy History** — permanent record of every deployment: approvals, manifests, before/after snapshots with diffs.
29. **Earlier REST deploy pipeline** — Diff → Package → Risk → Approve → Deploy; kept for history and the admin CLI.
29a. **Deploy → Lenses** — admin-only, no Git: compare source and target, review published new/changed Lenses (drafts disabled), block on a missing cube/process, approve the exact content hash, deploy under the target lock, verify by reading back, and keep history in the target model.

## AI

30. **MCP server** — 68 operations an AI agent (e.g. Claude Code) uses to build dimensions, cubes, rules and processes inside change sets; includes version copy and period builder tools.
31. **Built-in AI assistant** — generates views and subsets from a description (Anthropic API key).

## Lenses (in development)

32. **Lenses and the Lens Editor** — single-file HTML apps on live TM1 data with governed write-back, built and previewed in the IDE. The Workforce model's Lenses stay in TM1 with the model.

## Server and operations

30. **Jobs Monitor** — live background jobs, 4-second refresh, one-click cancel.
31. **Sessions Monitor** — sessions by user with threads; thread cancel and session disconnect.
32. **Server Admin** — sessions and server configuration; on V12, live metrics and maintenance mode (TM1 12.6+).
33. **Save data** — admin-only SaveDataAll with confirm and last-saved time.
34. **File Manager** — browse, upload, download and delete in the TM1 server's file space.

## Editing comfort

35. **Autocomplete and intelligence** — cube, dimension and function completions, signature help, hover docs with V11/V12 compatibility and deprecation, for Rules, TI and MDX.
36. **Function Catalog and Catalog Admin** — editable catalog behind completions and validation; Validate tests every function against the live server; overrides kept separate.
37. **Naming Dictionary** — the casing map the formatter uses (e.g. `subnm` → `SUBNM`).
38. **Cell Formatting** — a `Format` attribute controls number, percentage and coloured-string display.
39. **Explorer** — browse every TM1 object type with full create / edit / delete.
40. **Tabs and split panes** — drag to reorder, split right or down, move between panes, layout remembered.
41. **Keyboard shortcuts** — F1 or Ctrl+Shift+K in the app.

## Connectivity

42. **Direct or through PAW** — connects over the TM1 REST API directly or through PAW, on v11 and v12.

## 📸 Screenshots

| Rules Editor | TI Editor |
|---|---|
| ![Rules Editor](../images/features/1_screenshot.png) | ![TI Editor](../images/features/2_screenshot.png) |

| View Editor — Native | View Editor — MDX |
|---|---|
| ![View Editor Native](../images/features/3_screenshot.png) | ![View Editor MDX](../images/features/4_screenshot.png) |

**Split pane — View + Rules (dark theme)**

![Split pane dark theme](../images/features/5_screenshot.png)

| Cube Map | Rules Editor — Minimap + Rules lineage + Data sources |
| --- | --- |
| ![Cube Map](../images/features/6_screenshot_cubemap.png) | ![Rules Editor minimap and lineage](../images/features/8_screenshot_rules_lineage.png) |

| Native View Builder | Deploy Center — History |
| --- | --- |
| ![Native View Builder](../images/features/7_screenshot_cubeview.png) | ![Deploy History](../images/features/9_screenshot_deploy_history.png) |

**Deploy step by step — the release workflow**

![Deploy Release wizard](../images/features/10_screenshot_deploy_release.png)

---

## 🎬 Video series

Five playlists, one theme each — build with AI, everyday development, governed change, Lenses, and running it. Each short is 30–60 seconds. *(Videos are in production. Links will be added beside each short as it is published.)*

### 1. Build with AI
1. The IDE in 30 seconds — everything in one sweep, ending on "and AI can drive all of it"
2. An agent builds a model — cube, dimensions, rules and loading processes by conversation, inside a change set (MCP)
3. Blank server → working model — the same build, start to finish, condensed
4. No made-up functions — the function catalogue, checked against the live server, keeps AI-written TI and rules honest
5. Model health check by AI — point an agent at a model and get a report
6. The built-in assistant — describe a view or subset, it builds it

### 2. The developer's IDE
7. Rules editor — write, live checks, format, fold regions
8. Trace any cell — right-click: the rule chain, the transaction log, the notes
9. TI editor & debugger — breakpoints and watched variables
10. Smart completion & snippets — cube, dimension and element names as you type
11. Dimensions & subsets — hierarchies, attributes, MDX subsets
12. Views — native and MDX, write-back, auto-refresh when rules change
13. Cube Map — the whole model as a living diagram, including which process writes where
14. Find anything — quick process search, Rules + TI find & replace, and the guided MDX builder
15. Period Builder — a complete period dimension and its processes from a wizard

### 3. Governed change
16. Change sets — every save recorded, before/after for each object
17. Tests that live in the model — assertions stored in the TM1 server, run before release
18. From change set to release — a release commit holding exactly one change set (TM1 Git)
19. Approve & deploy — one step-by-step flow: test, close, commit, build the change-set release, review, approve, deploy and verify
20. Drift & read-only PROD — spotting hand changes; why PROD refuses edits
21. History & rollback — deploy history, object history, putting things back

### 4. Lenses
22. Command Centre — a live executive dashboard on TM1; click a region and everything follows
23. Working together — two screens: watch someone type, see saves flash, the History panel
24. Meeting mode — present, and everyone follows, each within their own security
25. Requests with line approval — capex as cards; finance approves; TM1 locks the line
26. Built to fit — every client's screens built for their own process, from shared, tested components and one company style

### 5. Running it
27. Sign-in per server, and users — creating users and groups the right way
28. Security without Architect — cube, element, cell and process security from the IDE
29. Server admin — sessions, jobs, configuration, maintenance mode

---

## ✨ Features

### Editors

| Editor | What it does |
|--------|-------------|
| **Rules Editor** | Monaco editor with TM1 rules syntax highlighting, live validation (CheckRules API) + static analysis (arg counts, keyword validity, line-accurate squiggles), **Check Now** button with green/red pass/fail glow, code formatter (3 structure presets), **#Region/#EndRegion folding**, lineage trace panel, **cell calculation trace** (shows full rule chain for any cell), snippet library, **post-save reference check** (dead cube/dimension warnings as amber toasts) |
| **TI Editor** | Four-tab editor (Prolog / Metadata / Data / Epilog), parameter editor, datasource editor with CSV file upload to TM1 server, run with output log, **error log viewer** (reads TM1 `.log` file inline after errors), static analysis (IF/WHILE/FOR/NEXT block structure, arg counts), **block folding**, debugger, snippets, **post-save reference check**, **Validate** toolbar button — tests every `TI_CATALOG` function against the live TM1 server |
| **TI Debugger** | Set breakpoints in any section, capture variable values at each breakpoint, watch panel, section-by-section execution |
| **Pivot drill-down (View Editor + Lenses)** | Any total opens, even when the query didn't return its children (fetched on demand). Right-click a row or column heading: Expand, Expand all levels below, Collapse, Expand this level for all, Show leaves only, Keep only this, Remove this (a warning above 2,000 new rows). View-only until saved; a drilled view saves as MDX. A dimension can use an **ALT H** (View Editor pill; Lens.pivot chip with `advanced: ['hierarchies']`). **Freeze top** pins the first row; unfreezing puts it back. A view of totals only isn't shaded grey (the stripes stay). |
| **Dimension Editor** | Hierarchy tree with CRUD, attribute grid, element search, bulk CSV import. **Alternate Hierarchies:** **+ Hierarchy → From an attribute** builds a second hierarchy (e.g. Positions *By Location*) from an attribute, optionally with the levels above taken from another dimension, and writes the TI process that keeps it in step (optionally run from another process) — never edited by hand. The editor marks an Alternate Hierarchy, says which process builds it, and shows where an element sits in each hierarchy; every Alternate Hierarchy gets its own **Default** subset. Attribute columns can be **dragged wider** and the widths are remembered per browser. Per-column **→A** button converts String attributes to Alias in one click (values preserved). **Format picker** for the Format attribute with colour swatch support |
| **Subset Editor** | MDX code view + visual element tree, static/MDX save, MDX preview |
| **View Editor** | Native and MDX view builder, cell grid with inline writeback, **auto-refreshes when rules for the same cube are saved**, **cell right-click → Trace** side drawer. A dimension pill can use an **Alternate Hierarchy** (e.g. *WFP Position › By Location*) — drag it like any dimension |
| **Guided MDX Builder** | Axis-by-axis view builder, subset filter builder, and an MDX editor for ad-hoc queries with a result grid — the **MDX** icon in the toolbar |
| **Chore Editor** | Schedule editor, step list, activate/deactivate |
| **Cube Editor** | Create and delete cubes, dimension assignment |
| **SQL Editor** | External database queries (SQL Server, PostgreSQL, MySQL, SQLite), schema browser, saved queries, post SQL as TI datasource |
| **Cube Map** | Interactive dependency graph of the whole model — auto-laid-out (dagre) nodes for every cube, with edges for rule calc references, feeders, and TI process writes. Click a cube to highlight its full transitive dependency chain (upstream + downstream) with a count; layer toggles for Rules/Feeders/Groups/TI; auto-clusters related cubes into groups; shows the TI **writer** for a cube and, one hop further, what **calls** that writer — so a generic reusable process (e.g. a Bedrock copy utility) is correctly attributed wherever it's invoked. Open the cube, its rules, or the process straight from the node. Minimap + legend included. The map keeps its place per tab (player step, phase focus, camera), follows the run scope during playback, and shows process and cube facts with links to the transaction log |
| **Rule Lens** | A cube's rules as reviewable items — the target area and measures each rule writes, its expression, the `DB()` cubes it reads, and its feeders. A reading aid, not TM1's evaluation order |
| **Data sources** | A strip in the Rules editor: everything that feeds the cube — TI writers with the measures they write, rule dependencies, TI readers, and processes that copy it. Same scan as the Cube Map, so cube names held in variables or passed to a generic copy process are found |
| **Process summaries** | A plain-English "what does this process do" for each TI process, written by AI or by hand and shown in the Data sources hover. Kept outside the TI code; a process that has changed since its summary shows as stale |
| **Runbooks** | A phased review of a model update: phases in business order on the left; on the right, the processes and chores for that phase, each expanding to its steps in code order, with a phase-filtered Cube Map |
| **Assertions** | The model's own tests — known-right answers stored in the TM1 server. List, add, edit, remove and run them; they run before release and after every build and deploy |
| **Deploy (TM1 Git, preview)** | The one deploy flow. One change set per release, in dependency order: test → close → commit → build release → review → approve → deploy → verify, with drift checks and a deploy lock. See [Deploy lifecycle](../deploy/DEPLOY_LIFECYCLE.md) |
| **Phantom change sets** | Closed sets whose touched objects no longer exist are detected automatically and hidden behind "Show N phantom"; no manual mark, and it does not filter files out of a catch-up |
| **Catch-up release** | Admin-only, once per target: Deploy → Catch up a server; bring a target with a recorded deployed commit level with DEV in one reviewed release, with covered sets and target-only objects shown before approval. Includes a reviewed target-only delete list, recorded in the approval and deploy log |
| **Covered sets** | After a clean catch-up deploy, the older closed sets it carried count as released and no longer block in-order releasing; open sets stay in play |
| **Deploy History** | Model deploy records and approvals first (a catch-up is labelled), then earlier REST-pipeline archives in a collapsed section |
| **Deploy → Lenses** | Admin-only, no Git. Compare the source's published Lenses with a target (new / changed / same / draft), with drafts listed but disabled and target-only Lenses offered for deletion. A Lens whose `config.writes` / `config.runs` names a cube or process missing on the target is a **blocker**, not a warning. Approval binds the exact per-Lens source hash and the plan hash — if the source changes, deploy refuses. The deploy takes the target's deploy lock, saves each Lens as published, reads it back to verify its hash, applies only the approved deletes, and records per-Lens results and history in the target model (`Applications/Governance/LensDeploys`) |
| **MCP server (external LLM)** | A standard Model Context Protocol server (`tools/tm1mcp`, 67 operations) that **external LLM agents connect to** — Claude Code or any MCP-compatible client — to build dimensions, cubes, rules and processes by conversation, change-set gated. See [`docs/ide/MCP_SERVER.md`](MCP_SERVER.md) |
| **Lens Editor** *(in development)* | Build a Lens — a single-file HTML Lens on live TM1 data — and preview it in the IDE. Start blank or from one of your own Lenses, set its JSON config, and pick its icon or image for the Lens app home page. Patterns are read-only worked demonstrations |
| **AI assistant (built-in)** | The IDE's inline helper generates views and subsets from a description (Anthropic API key) |

> ⚠️ **MCP is still early and needs more real-world testing** before treating it as production-hardened. It's also a genuinely different trust boundary from the rest of the IDE: pointing it at an external/third-party LLM means that LLM gets tool access to write to your TM1 model (dimensions, cubes, rules, processes) inside whatever change set is active. Review what an agent proposes before approving/deploying it, keep MCP-driven work inside change sets (never Release mode) so it's diffed like anything else, and don't point it at a server you wouldn't want an unreviewed process run against.

### Server & Operations

| Tool | What it does |
| --- | --- |
| **Change Sets** | Popup (Clock icon) listing every change set for the server — active and deployed. Expand one to see its full change log grouped by action (rules saved, process created, element renamed, etc.), open any changed object directly, view a before/after diff inline, add a note, resume a closed change set, or hit **Release** to open the step-by-step release wizard for the latest closed change set |
| **File Manager** | Browses the TM1 server's own `Files` file space over the REST API — breadcrumb folder navigation, upload/download/delete — for managing TI datasource files without touching the OS filesystem directly |
| **Naming Dictionary** | A tab inside Catalog Admin: an editable input→output identifier map the code formatter uses to capitalise Rules/TI/MDX function names (e.g. `subnm` → `SUBNM`). Ships with IBM's default casing, supports custom entries per language, search/filter, import/export as JSON, reset to defaults |
| **Transaction Log** | Side panel showing a cube's real transaction log — timestamp, user, old value → new value — either for the whole cube or filtered to one cell intersection (e.g. from the cell right-click menu's Log tab) |
| **Jobs Monitor** | Live list of TM1 background jobs/processes on the server with status (Running/Completed/Cancelled/Aborted), auto-refreshing every 4 seconds; cancel any running job in one click |
| **Sessions Monitor** | Active TM1 sessions grouped by user, each expandable to its running threads (state + function), with per-thread cancel and per-session disconnect |
| **Save data** | Header button (admins only) writes all changed cube data to disk with `SaveDataAll`, confirms first, shows a spinner, and keeps the last-saved time per server in its tooltip. |
| **Server Admin** | **Admin** in the status bar. Sessions (with disconnect) and a read-only tree of the server's active configuration on every version; on V12 also a Status tab — live server metrics and the maintenance-mode toggle (TM1 12.6+). Tabs a server's version doesn't support are hidden |
**Who can open Admin.** The Sessions, Admin and Jobs controls, and the User Management icon, appear only when the signed-in user is in the TM1 `Admin` group on the selected server. The monitoring list routes stay readable to any signed-in user, but admin mutations — disconnect/kick, job/thread cancel, user and group changes, maintenance mode, configuration, metrics and catalog overrides — return `403 TM1 Admin group required` for non-admins.

| **Simple mode** | Per server, for people who just edit: hides the Deploy menu, change sets and the change set prompt on save. Switched in **Admin → IDE** (TM1 admins only) or set in `config/servers.json`. Saves are still recorded with the user, and an AI agent still needs a change set. Off by default — see [Setup](SETUP.md#simple-mode-optional) |

### 🗓️ Period Builder

A wizard that generates a fully structured, production-ready Period dimension — elements, hierarchy, all attributes, and the three TI processes that maintain it — without writing a single line of code.

#### What it builds

For any fiscal year configuration (calendar year, April start, July start, etc.) across any year range, it generates:

#### Element structure

| Element type | Example | Purpose |
| --- | --- | --- |
| Monthly leaf | `2025-04` | Source data and reporting periods |
| FY consolidation | `FY2026` | 12-month fiscal year rollup |
| OBL leaf | `2026 OBL` | Opening balance — separate from actuals |
| YTD consolidation | `YTD FY2026 P06` | Jan–Jun accumulation for FY2026 |
| YTG consolidation | `YTG FY2026 P06` | Jul–Mar remaining months for FY2026 |
| LTD consolidation | `LTD FY2026 P06` | OBL + YTD P06 |
| Umbrella C | `All Periods`, `All FY`, `All YTD` | Cross-FY aggregations |
| Rolling (optional) | `Rolling 12`, `Rolling 6`, `Rolling 3` | Forward-rolling windows from current period |

#### Attributes per month leaf — all computed, none entered manually

| Attribute | Type | Example |
| --- | --- | --- |
| `Caption` | Alias | `Apr-25` |
| `Long Name` | String | `April 2025` |
| `Fin Year` | String | `FY2026` |
| `First Period` | String | `2025-04` |
| `Last Period` | String | `2026-03` |
| `Previous Period` | String | `2025-03` |
| `Next Period` | String | `2025-05` |
| `Calendar Year` | Numeric | `2025` |
| `Calendar Month` | Numeric | `4` |
| `Days in Period` | Numeric | `30` |
| `Period Start Serial` | Numeric | `45751` (Excel/TM1 serial) |
| `Period End Serial` | Numeric | `45780` |
| `Is Current Period` | String | `Y` / blank |
| `YTD` | String | `YTD FY2026 P01` |
| `YTG` | String | `YTG FY2026 P01` |
| `LTD` | String | `LTD FY2026 P01` |
| `Period Type` | String | `Month` / `OBL` |

#### Three generated TI processes

| Process | Parameters | What it does |
| --- | --- | --- |
| `{dim}.Build` | `pFirstFY`, `pLastFY`, `pFYStartM`, `pCurrentPeriod` | Creates (or extends) the dimension — elements, hierarchy, attributes. Idempotent — safe to re-run, only appends, never deletes. |
| `{dim}.Refresh Subsets` | `pCurrentPeriod`, `pFYStartM` | Destroys and recreates all named public subsets relative to the current period. Run monthly from a chore after rollover. |
| `{dim}.Rollover` | `pCurrentPeriod`, `pPeriod` (optional) | Advances `Is Current Period` one month forward (or jumps to a specific period if `pPeriod` is supplied), then calls `.Refresh Subsets`. |

#### Wizard inputs

- Dimension name, FY start month, first/last FY
- Year format (`FY2026` / `FY2025` / `2026`), month format (`YYYY-MM` / `Mon-YY`), caption format, long name format
- Include Total member, Include Is Current Period attribute
- Subset selector — choose which of 16 named subsets to generate (All Periods, All FY, Current FY, YTD, YTG, LTD, Rolling 12/6/3, etc.)
- Live FY boundary preview before generating — shows each FY label mapped to its calendar months

#### Subset selector

16 named subsets, each rebuilt by `.Refresh Subsets`. Eight are on by default:

| Subset | Default | Requires current period |
| --- | --- | --- |
| All Periods | ✓ | |
| All FY | ✓ | |
| Current Period | ✓ | ✓ |
| Current FY | ✓ | ✓ |
| Prior FY | ✓ | ✓ |
| YTD | ✓ | ✓ |
| YTG | ✓ | ✓ |
| LTD | ✓ | ✓ |
| Prior Period | | ✓ |
| Next FY | | ✓ |
| Prior YTD / YTG / LTD | | ✓ |
| Rolling 12 / 6 / 3 | | ✓ |

Subsets that require `Is Current Period` grey out in the selector if that attribute is not included.

> The dimension design is also available as a standalone reference — see [tm1_period_dimension](https://github.com/falconbi/tm1_period_dimension) for the Python builder and TI source files.

---

### 🔍 Cell Trace — Right-Click → Trace

Right-clicking any cell in a view opens a popup with the cube name and element strip. Clicking **Trace** opens a 440px right-side drawer:

- **Rule statements** — each `DB()`, `ATTRN()`, `ATTRS()` call annotated with resolved live values
- **Components** — type badge (RULE / CONSOLIDATED / BASE / FEEDER) and current value per component
- **Drill-down navigation** — click any same-cube component to drill in; breadcrumb stack + Back button

### 🔎 Used In — Impact Analysis

The **Used In** panel in the View Editor shows every place in your TM1 environment that references the current view or its parent cube. Click the **Used In** button in the toolbar to expand it.

The panel has two sections:

#### TI Processes

Scans all TI process code on the connected server for references to the cube or view name. Lists every process that contains a match — useful for understanding what automation will be affected before you rename or delete an object. Works with all connection adapters (`direct-v11`, `paw-native`).

#### PAW Books

Walks the PAW content tree (`/shared` and `/users`) looking for dashboards and workbenches that embed the current view. Each matching book is shown as a clickable link that opens it directly in PAW.

> **Requires paw-native.** PAW Books uses the `pacontent/v1` workspace API — a PAW-specific endpoint that has no equivalent in the TM1 REST API. When the IDE is connected via `direct-v11` (no PAW), the PAW Books section is silently suppressed. The TI Processes section still works regardless of adapter.

---

### 🎨 Cell Formatting

Add a `Format` attribute (String type) to your measure dimension to control display in the View Editor:

| Format value | Effect |
| ------------ | ------ |
| `#,##0` | Integer with thousands separator |
| `#,##0.0` | One decimal place |
| `#,##0.00` | Two decimal places |
| `$#,##0` | Dollar with thousands separator |
| `#,##0.0%` | Percentage — store `0.101` → display `10.1%` |
| `#,##0.0%/100` | Percentage — store `10.1` → display `10.1%` |
| `@` | String cell — cyan (dark) / teal (light) |
| `@blue` / `@#ff0000` | String cell with named or hex colour |

### 🔎 Explorer

Browse and manage all TM1 objects: cubes, dimensions, subsets, views, processes, chores. Full CRUD for every object type — inline `+` buttons to add objects without leaving the explorer.

### 🗂️ Tabs & Split Panes

- Drag to reorder tabs within a group
- Right-click any tab: Split Right, Split Down, Move to other pane, Close others, Close to right
- Arrow button on tab hover — instantly send a tab to the other pane
- Toggle horizontal/vertical split without closing panes — direction persisted across sessions

### 🔎 Search and Replace

There are two deliberately different search surfaces:

- **Quick process search** — `Ctrl+Shift+F` (Explorer). Searches TI process code only,
  through `GET /api/processes/search`; it is the fast "where is this process?" lookup.
- **Find & Replace** — the Find panel. Searches Rules and TI together through
  `GET /api/search/index`, and can replace across both. That is the cross-object search.

### 💡 Autocomplete & Intelligence

Context-aware Monaco autocomplete across all three TM1 languages (Rules, TI, MDX):

- **Cube name / dimension name** completions with full snippet expansion and dimension tab stops
- **Function keyword completions** — correct parameter signatures from the catalog
- **Signature help** — triggered on `(`, shows param names and descriptions; active parameter highlights as you type
- **Hover docs** — hover any function name for description, param list, return type, V11/V12 compat, deprecated warnings

### 📚 Function Catalog

<details>
<summary>The intelligence layer behind completions, validation, and hover docs — click to expand</summary>

The function catalog drives autocomplete, signature help, static validation, and hover documentation. It is fully transparent and user-editable via the **book icon** in the header.

#### Catalog files

| Catalog | File | Language | Purpose |
|---------|------|----------|---------|
| `RULES_CATALOG` | `client/src/lib/tm1-completion.js` | Rules | Rich schema entries — drives completions + `rules-validator.js` |
| `TI_CATALOG` | `client/src/lib/tm1-completion.js` | TI | Rich schema entries — drives completions + `ti-validator.js` |
| `TM1_FUNCTIONS` | `client/src/lib/tm1-functions.js` | Rules + TI | Named-param signature help, Monarch highlighting |
| `MDX_CATALOG` | `client/src/lib/tm1-mdx-catalog.js` | MDX | Category-grouped MDX functions with templates |

#### Rich catalog schema

```js
DIMSIZ: {
  params:      ['dimname'],
  returnType:  'numeric',
  description: 'Returns the number of elements in a dimension.',
  compat:      'both',      // 'both' | 'v11' | 'v12'
  deprecated:  null,
  isStatement: false,
}

CELLPUTN: {
  params:      ['value', 'cubename', 'element*'],  // '*' = variadic
  returnType:  'void',
  description: 'Writes a numeric value to a cube cell.',
  compat:      'both',
  deprecated:  null,
  isStatement: true,        // cannot appear in an expression
}
```

#### What validators catch

- Unknown function name → `error` squiggle
- Wrong argument count → `error` squiggle
- `deprecated` set → `warning` squiggle with the deprecation message
- TI-only function used in Rules → `error`

#### Catalog Admin UI

The **book icon** in the header opens the Function Catalog — four tabs: TI Functions | Rules Functions | MDX Functions | Naming / Formatter.

- Edit compat, add functions, see deprecated warnings
- **Validate** button — tests every catalog entry against the live TM1 server (creates a temp process per function, deletes immediately). Results overlay ✓ / ✗ per row.
- User overrides persist to `config/function-catalog-overrides.json` — built-in catalog is never modified

</details>

---

## ⌨️ Keyboard Shortcuts

Keyboard shortcuts are available throughout the IDE. Press `F1` or `Ctrl+Shift+K` inside the app to open the full shortcut reference.
