# Bug fixes

Every bug-fix commit, newest first, by the date it was committed. Generated from the git history;
commits that mixed a fix into a feature are included too. New features are not listed here.

166 fixes from 2026-05-20 to 2026-10-10, plus 46 entries for 11–27 October, 6 for 28 October–1 November, 7 for 2 November, 4 for 5 November, 10 for 6 November, 9 for 9 November, 8 for 15 November, 3 for 17 November, 9 for 18 November, 8 for 19 November and 2 for 20 November. Last updated 2026-11-20.

← [Back to README](../../README.md)


## December 2026

### 2026-12-02

- **MCP cell reads had no member names** — `read_cells` and `execute_view` returned each cell's value and ordinal only, so the AI had to work out from the order of the query which number belonged to which member — easy to get wrong on a multi-row result. Each cell now carries its `column` and `row` names (multi-dimension tuples read `A / B`), and the members that are the same for every cell (WHERE/title axes) come back once as `context`, which also shows any default members TM1 filled in. Masking is unchanged; checked live on TM1_Test_DEV

- **Capped cell reads downloaded every row label** — `executeMDX`/`executeView` capped the cells but still fetched every tuple on every axis, so a 500-cell read of a query with millions of rows downloaded millions of row labels first (slow, heavy on TM1 and the IDE/MCP). They now read the axis sizes first and cut only the outermost axis (normally the rows) to the rows the returned cells reach; inner axes stay whole, so cell-to-member mapping (including MCP masking) is unchanged. Checked live on TM1_Test_DEV: capped and full reads map every returned cell to the same members and values

- **MCP partial reads on large cubes** — `read_cells` and `execute_view` cap the cells they return (500/2,000 by default) and only said `truncated: true`, so an AI agent could not tell 500 of 600 cells from 500 of 4 million, and might summarise a sample of a large production cube as if it were the whole. Both tools now return `total_cells` (the cellset's full size, from the axis cardinalities) and, when cut short, a warning telling the agent to screen in TM1 with MDX (FILTER, TOPCOUNT, totals) instead. `truncated` is also exact now: a read that lands exactly on the cap but returned every cell is no longer flagged

## November 2026

- **Alternate-hierarchy subsets** — Subset files carried the dimension but not the hierarchy, so alternate-hierarchy subsets were applied and verified against the main hierarchy and could fail post-deploy verification. `objectFromFile` now keeps the hierarchy and apply/verify use it

- **Release verifier and subset/view parents** — TM1 Git’s pull plan names the parent dimension for a subset change (and cube for a view), so the deploy check refused a release carrying only the subset/view. The expected plan keys now include those parents

- **Catch-up approval dependencies** — Approval ran CheckRules against the old target before the catch-up created its cubes/elements, so a valid catch-up was refused. Catch-ups now keep the release link check but skip the rule/TI checks against the pre-pull target

- **Release/catch-up renames** — Git reported a renamed process JSON as `R`, but the release treated it as an add and left the old base file behind; that stale JSON still linked a deleted `.ti` and broke the pull plan. Renames now remove the old path before adding the new one

- **Release paths with non-ASCII names** — Git quoted names containing characters such as an em dash, so the catch-up passed a quoted pathspec to `git checkout` and failed. The shared Git helper now disables path quoting

- **Catch-up on TM1 v11** — `GitStatus` can return `DeployedCommit` without `LocalCommit`, so a committed DEV was reported as having no pushed commit. The catch-up source commit now falls back to `DeployedCommit.ID`

- **Phantom change sets** — Proof/lab sets whose objects had been deleted still appeared in the active list and needed a manual mark; the mark also could not be trusted to exclude files. Closed sets whose touched objects no longer exist are now detected automatically and hidden as history only; the manual mark/unmark routes and UI are gone

- **Won’t deploy on older change sets** — Marking failed on sets that predate model-owned history: the local set had no `Applications/Governance/ChangeSets` record, and the model-first update threw. The update now backfills a closed record from the local log before writing the mark; a caller with no session still fails loudly

- **Change Sets — Won’t deploy** — The mark/unmark controls were hidden for a TM1 admin who was not the set’s owner, even though the server authorises admins. The row now treats the server admin as an owner, so the hover control appears

- **Catch-up approval** — A catch-up change set is created closed and empty, so it has no close-test snapshot; the approval gate treated that as a failing test and refused it. Catch-ups now skip the tests requirement (ordinary releases still require a clean recorded result)

- **Git token after restart** — Startup copied the saved token into `process.env.TM1_GIT_TOKEN`, so the setup screen reported “from .env”, refused to save a replacement and left an expired token stuck. The seeding is gone: every reader goes through `gitSecrets.getToken()` (env first, then the saved file), and saving no longer writes the environment

- **Release dependencies** — A subset or view was matched to its owning change set by type and name only, so a `Default` subset on one dimension falsely owned `Default` on another. Rebuilding a release could refuse with the wrong owner and hide unowned “Add to this release” items. Dependency ownership now uses the same type/name/parent key as the change set itself

- **Git token setup** — `.env`’s `TM1_GIT_TOKEN` silently overrode the token saved from the setup screen after a restart, and an already-linked server still opened on a blank link form. `git-secrets.tokenSource()` now reports env/saved/none without the value, saving is refused with a 409 when `.env` owns the token, the status route returns the source (and a token-expiry hint on failure), and the linked screen shows the link, token source and a deliberate “Link to a different repo” path

### 2026-11-20

- **rules formatter structure** — Formatting a selection used the previously saved Verbose/Structured setting, not the option just chosen. "No Change" fell back to the old line formatter and flattened multi-line calls. The chosen structure now applies to both whole-document and selection formatting; No Change was removed and **Undo format** restores the text from before the last format
- **Lens editor on tab move** — Moving a Lens tab to another pane remounted the editor, resetting its Published/Draft state and any unsaved code. The editor now keeps its state per tab across the move and discards it only when the tab is closed

### 2026-11-19

- **CRLF checkout fails the MCP docs test** — Git for Windows checked `docs/ide/MCP_SERVER.md` out with CRLF, so the generated tool-table test compared LF with CRLF and always failed on Windows. Added `.gitattributes` (`* text=auto eol=lf` plus the binary image/font types) and the test now normalises CRLF before comparing

- **Sign-in with a TM1 server's port** — `url` pointing at a TM1 server instead of the Admin Server returned "Could not reach … 401", which read as a bad password, and nothing was logged. The Admin Server lookup now names the cause (a TM1 server answered, the Admin Server is unreachable, or the server is not listed) under `ADMIN_HOST_LOOKUP`; the sign-in route logs it once without the request body and shows the setup message

- **Lens drafts and previews** — A Lens app with drafts switched on showed every draft to everyone, and a draft could change data or run processes. Drafts are now limited to their author, chosen reviewers or a TM1 admin, and are display-only until published; the home-page hover preview also runs read-only, so a Lens cannot write or run just by being peeked at
- **Lens history and trace** — History with no slice returned every user's cells, values and notes from the local activity log, and a rule trace skipped the TM1 readability check the other cell routes use. History now shows only your own activity when no slice is given, checks each cube in a slice and drops unreadable entries; trace checks the cell first
- **Lens activity log** — A failed append after a successful TM1 write or run returned an error, so the person could retry a change that had already happened. Logging is now best-effort: the write/run reports success and the failure is a console warning

- **Lens app behind a TLS proxy** — The app built the toolkit URL and the session cookie from the HTTP hop it saw, so behind PAW or another HTTPS proxy the toolkit was blocked as mixed content and the cookie was not Secure. A new `trustProxy` setting makes `req.secure`/`X-Forwarded-Proto` drive both, and the sign-in page says HTTPS
- **Lens session expiry in an open Lens** — A bridge call after the session expired surfaced as a Lens error and left a dead screen. The host now returns to sign-in and comes back to the same Lens; deep links carry their path through sign-in (internal paths only)
- **Lens live connections and idle** — Page views did not count as activity, and an SSE stream kept running after the idle sweep ended the session. Page views now touch the session, and the stream closes when its session is gone

### 2026-11-18

- **deploy release wording** — A release refused when an object belonged to another change set, then told the user to "release that change set first, or together" and, for a failed rule reference, to "build a combined release". Releases are one change set at a time, in dependency order; both messages (and the CheckRules note) now say `Release "<owner>" to <target> first, then rebuild this release.`
- **deploy release** — A release shipped an object file without the subsets, views or hierarchies its `@Code.links` named, so TM1's pull failed with "Cannot open the file specified by link". `buildRelease` now runs a link closure over the whole release tree, adds missing unowned files from DEV (listed as `addedAsDependency`), refuses a file owned by another change set by naming it, refuses a link that exists on neither side, and repeats until stable; `checkDependencies` blocks an older broken release before approval
- **governance manifest** — A fresh IDE decided model ownership from two local marker files, so a server whose model owned its change sets, approvals or deploy state looked unmigrated; the IDE then wrote local copies beside them. Ownership now comes from `Applications/Governance/manifest.json` (read per server + identity, cached 30 seconds, errors never cached). A missing or unreadable manifest throws an error naming the tool command, and no local marker is read or written
- **change sets** — A model-owned change-set document that could not be read was silently skipped, so a damaged record simply disappeared from the list. It now fails the list and names the exact document on the server
- **first pull** — `firstPullAnalysis` was exported but never called, read only each dimension's main hierarchy, and treated every failed read as "no loss". It now clones the branch into a throwaway folder, compares every hierarchy (skipping `Leaves`), lists target-only cubes/dimensions/processes/chores and element loss, and fails closed with the object and TM1's message. First pull re-runs it immediately before executing and requires the exact sentence for that run; the setup screen shows the plan, target-only objects and loss table, and hides the confirmation box when the analysis is incomplete
- **cube data sources** — Every TI writer with a summary showed "summary stale": the read-time join passed no process meta, so the summary hash was compared with `undefined`. Writers now join the process meta exactly as readers do, and the index no longer sets summary fields the join overwrites
- **cube data sources** — A failed process read returned the bare cube map instead of `{ cubes, processes, viewSources }`, so the Data Sources strip said "no sources" and the process facts/summary list threw a `TypeError`; the failure was then cached for 30 seconds. The index now returns the full shape with `scanError`, and a failed scan is retried rather than cached

### 2026-11-17

- **file read status** — Reading or uploading a file returned a bare 500 for every failure, including TM1's own 404. Both handlers now report the status the TM1 client supplies (404 for a missing file) with TM1's text
- **process datasource preview (empty file)** — Previewing an empty ASCII file with a header row threw `Cannot read properties of undefined (reading 'split')` because it read the missing first line. An empty file now shows numbered columns and no rows
- **process datasource preview** — An ASCII file's Preview showed the bare server error on v11 instead of naming the requirement: `request()` already throws on a non-2xx answer, so the `if (!r.ok)` branch that held the "Reading server files needs Planning Analytics v12" message never ran. The preview now catches the thrown error and shows the v12 guidance when the server's own message is empty or generic (a bare 404/500), and drops the hand-built `x-ide-token` headers because `apiFetch` already adds the token

### 2026-11-16

- **Lens generate** — The Lens editor's Generate request was registered after `POST /api/lenses/:name`, so it was handled as saving a Lens called "generate" and never reached the AI. The route split moved it before the parameter route; the route-table test now enforces static-before-parameter ordering
- **Lens status** — Saving a published Lens sent `publish:false`, silently unpublishing it. Save now leaves the status alone, Publish publishes, and Unpublish asks first; new Lenses still start as drafts
- **Lens app settings** — A missing `config/lens-app.json` silently started the app against the example `24Retail` server. It now fails with the actionable create-file error; the example is used only in `--demo` / `LENS_DEMO=1`, and logs that it is demo data
- **Lens editor identity** — After the first save or a rename, the preview still used the old tab name, so write/run checks ran against the wrong Lens. One save-state helper now moves both the saved name and the tab label to the name the server returned
- **Lens read bridge** — Reads (`execMDX`, `readCell`, `meta`, `hierarchies`, `elementTree`, `cell-*`) bypassed `config.access` because they carried no Lens name. Every host call now sends the opened Lens, and the Lens app requires it and checks visibility (cached 60 seconds) before dispatch
- **Lenses publish gate** — Drafts were hidden on the home page but could still be opened, framed or fetched by name, and the status/group predicate was copied in four places. One `visibleTo` now owns the publish + group check and every list, page, frame and API route uses it
- **sessions** — Server Admin's Kick button sent a numeric row index (or `undefined`) instead of the TM1 session name, so it could disconnect the wrong session. One `sessionKey` helper now resolves `Name` (v11) → `ID` → `SessionID` for Server Admin and the Sessions Monitor
- **user provisioning** — The New User route called `createClient` and patched groups itself, bypassing `provisionUser`'s two-run workaround; TM1 could create the account with no usable password while the test suite stayed green. The route now calls `provisionUser`, has a route-level two-run test, and the duplicate create route is gone
- **user management** — The New User form started with `ADMIN` selected, so an ordinary create silently granted full administration. It now starts with no groups, lists `ADMIN` last with a red "Full administrator" label, and shows the selected groups on the Create button
- **admin authorization** — The Sessions, Admin and Jobs controls were visible to every user, and session/thread/job cancel, maintenance, configuration, metrics, user management and catalog override routes accepted any IDE token. One cached TM1-Admin check now gates every admin mutation and sensitive read, `/api/auth/servers` carries `isAdmin`, and the UI hides those controls for non-admins
- **MCP assertions** — `add_assertion` / `remove_assertion` are deliberately ungated, but their writes were invisible in the change log. They now log `ASSERTION_ADDED` / `ASSERTION_REMOVED` (shown in Change Log), and the tool docs state the exception
- **MCP assertion baselines** — the MCP could add, list, run and remove assertions but not update an expected value after a reviewed data change. `update_assertion` now changes `expected`/`tolerance`/`why` by id, records the from/to/why in the assertion history and logs `ASSERTION_UPDATED`
- **MCP project discovery** — Claude Code silently lost the TM1 MCP because the gitignored project `.mcp.json` was missing; it fell back to a personal `tm1` entry for a different project, so no tools appeared. Recovery is to copy `.mcp.example.json` to `.mcp.json`, set the server and mode, and reload VS Code; the MCP startup line should say 68 tools
- **MCP related objects** — Cube dimensions, chore steps, and active-thread process/function fields leaked names the visibility policy denies. They now filter or show `(not visible)`; a view on an allowed cube remains fully readable by design
- **MCP attribute values** — `build_dimension` and `add_elements` wrote attribute values (including default Format values) without change-log entries, so MCP-built attributes could not reach the target through the deploy manifest. Every MCP attribute write now goes through one `logAttributeValue` helper that records before/after as `ATTRIBUTE_VALUE_SET`
- **change sets** — The IDE close route wrote the model-owned closed record while the MCP close only wrote the local log, so agent-closed change sets were invisible to a fresh IDE. Both now call one `closeChangeSet` service that persists the model record before closing locally
- **MCP tools** — `check_feeders` was classified read-only but called a feeder recalculation endpoint that does not exist on TM1 v11. It was removed, with its unused `TM1Client` method, and the docs/tool counts now derive from `guard.js` with a test preventing drift
- **MCP assertions** — `add_assertion` executed the supplied MDX as the builder and returned the value, bypassing the read policy and reader identity; stored assertions were also run without a policy check. The add tool now only stores the assertion and points at `run_assertions`; run/list check each stored MDX against the read policy, report denied ones as `not visible`, and never execute them
- **assertions** — Running one assertion returned a result without recording it in `}TestResults`; assertion writes used `gateReadOnly` rather than the normal model-write gate; invalid `expected`/`tolerance` values were stored as NaN and client-supplied author/change-set fields were trusted. Single runs now record history, writes use `gateWrite`, numeric fields are validated, identity/change-set come from the server, and a history read failure shows an error instead of "no history"
- **change sets** — Any user could close, resume or edit another user's change set by id. Close/resume/description now require the owner (case-insensitive) or a TM1 admin, all three check read-only posture first, and the Change Log hides Close/Resume/pencil for someone else's set
- **drift** — A standalone drift check pushed the target's live state to `prod-live` without the target's deploy lock, so two checks or a check plus a deploy could race. Standalone checks now take the same lock (a deploy's internal check skips it because the deploy already holds it) and a concurrent check returns busy
- **Git readiness** — Readiness findings were warnings in the old risk report and the Git push route did not scan at all, so a blocker could be linked/pushed. The Git push route now runs the readiness scan and refuses on blockers (returning the findings), readiness errors are blockers when the transport is Git, and the setup screen disables Link/Commit while the last scan has blockers
- **deploy** — A successful first pull applied the repo but recorded no target anchor, so the next release said "no recorded deployed commit" and drift fell back to TM1's `DeployedCommit`. First pull now records the pulled commit through `git-state.recordDeploy` and returns it
- **deploy** — The pull-plan check silently ignored operations it could not parse, so an unrecognised TM1 Git operation could ride along with a release. `parsePlanOp` now marks unknown operations and `execute()` refuses, listing the raw operations
- **deploy / attribute values** — Attribute edits were invisible to change sets: the UI and bulk importer wrote values without a log, the manifest parsed the old attribute fields backwards and omitted subset/view/chore deletes, and reconcile skipped blank values. The writers now log `ATTRIBUTE_VALUE_SET` with the preceding value, the manifest carries the correct dimension/element/attribute pairs and delete types, and a blank value clears the target. The MCP `set_attribute_values` tool logs the same record
- **deploy** — `execute()` could skip reconcile and control checks when the request omitted `source`, and it trusted a caller-supplied source that might not be the approved change set's server. The approval's linked change set is now the authoritative source (mismatch refused, source required when there is no linked set), reconcile and control checks always run, and reconcile errors/skipped deletes make `controlOk` false with explicit reasons
- **process summaries** — Adding, editing or regenerating a summary wrote `data/process-summaries.json` without the `gateReadOnly` check the house rules require. Both summary writes are gated now, the read-modify-write cycles are serialised, and the summary map is read once per index/request instead of once per process
- **runbook / search / trace errors** — The Runbook silently showed "No description" when `/api/process/summaries` failed, and Find & Replace showed "No matches" when the search index failed. Both now surface the error. `/api/cube/trace` uses `fail(res, e)` like the other TM1 routes, and the search-index route logs under its own name
- **rule lens** — Rules with an element name containing `]` (encoded `]]`) or an apostrophe (`O''Brien`) were misread: areas were cut at the first bracket, escaped quotes confused statement/list splitting, and measures disappeared from the By-measure view. The parser now uses the `]]`-aware bracket pattern and treats `''` as an escaped quote; feeder target cubes are included in the missing-cube check and labelled "feeds"
- **cell trace** — Right-clicking a second cell while the trace panel was open kept the first cell's stack and kept tracing the old coordinates. The panel is now keyed by the trace context so a new cell starts a fresh stack, while the saved stack is still restored for the same cell. After a cross-cube drill, the "other cube" label now compares against the current stack entry rather than the original cube
- **find & replace** — Replace ran every save in `Promise.all` without checking the HTTP responses, so a read-only server, permission failure or conflict was reported as a successful replacement. It now checks each response, lists failures, keeps failed objects in the preview, refuses to overwrite open dirty Rules/process tabs, and refreshes clean open tabs after a successful save
- **cube map / data sources** — The Cube Map route and the Rules Data Sources strip had two copies of the process scanner, already differing (the strip saw only the first DB() on a line and missed DBS()). The Cube Map model now lives in `core/cubemap.js` and both use the shared comment/argument/name helpers and the global DBS?-aware rule scan; control processes are excluded from both unless explicitly requested
- **model cache** — The Cube Data Sources / process-summary index was cached by server alone, so a user with broader TM1 access could populate an index later served to a different user. The cache key now includes a hashed per-user session identity, is capped at 50 entries, and `invalidate(server)` clears every user's entry for that server
- **TI validators** — The client scanned commented-out calls, so `# CellPutN(1)` could produce an argument warning; the scanner now strips `#`/`//` comments first. The MDX validator ignores `--`/`//`/`/* */` comments too. Unknown functions are warnings on both the client and server paths, and the server no longer rejects `STR` (the catalog says it is valid in both languages)
- **catalog admin** — Validate built every test as `Name(args);`, so functions that return a value were compiled in the wrong position and could be marked invalid; Rules functions were compiled as TI. It now uses the CLI's statement/assignment builder, labels the Rules action "TI-compile check", and Apply opens a review list (unchecked for Rules, checked for TI) instead of suppressing every failure in one click. The last suppression can be undone from the tab footer
- **rules/TI validators** — Optional trailing arguments were rejected: `SUBSETCREATE('D','S',1)` and `PARSEDATE('2026','01','01')` were reported as too many arguments because the client checked only the minimum. Both client validators now use the shared `deriveArity` bounds (`argCount < min || argCount > max`), so optional and variadic signatures are checked the same way as the server lints; a table test runs the client and server derivations together
- **rules formatter** — Grouped expressions are now kept as a group in the parsed tree and the structured/verbose presets emit the brackets, so `(1 + 2) * 3` formats without becoming `1 + 2 * 3`. The presets and structure pickers are re-enabled, and a 20-rule round-trip test compares tokens for every preset and formatter
- **rules formatter** — The tokenizer read `1+2` as one number because it consumed `+`/`-` after any digit; it now only takes an exponent sign (`1e-3`), so formatting and validation see the operators
- **rules formatter** — The TM1 Verbose and TM1 Structured presets formatted with an expression parser that discarded parentheses, so `['X'] = N: (1 + 2) * 3;` became `1 + 2 * 3` and the rule calculated a different number. Both presets and the structure pickers are disabled until grouping is preserved; anyone who used them should re-check rules containing brackets
- **views** — The same saved view opened from Explorer used `cubeview:…` while Cube Map and Model Health used `view:…`, so it could appear twice and "already open" failed. One `viewTabId` is used everywhere (default view keeps the three-segment id); rules/process/dimension/subset ids live in the same helper file
- **rules/TI/view/subset** — The “someone else changed this” banner was computed from refs set in an effect after the memo, so the first conflict could be missed. The baseline is state now, the decision is a pure tested function, and the React ref warnings in `useApi` are gone
- **workspace** — `forge.json` saved the full editor bodies and dirty flags from whatever the last tab/layout action happened to hold, and restored them on reload (stale content, or a saved tab showing as dirty). It is now layout only: tabs, splits and active ids; the server strips an old client's content/dirty too
- **tabs** — Closing a pane, closing other tabs or closing to the right discarded unsaved Rule/TI/subset tabs without asking (only the single-tab close did). Every close path and a browser-close `beforeunload` now use one dirty check that names the tabs
- **pivot** — CSV exported raw cell values while the grid and the copy table applied the element's TM1 Format. CSV now uses the same display path (tooltip: "values as shown")
- **grid** — With two grids open (split panes), Ctrl+F focused every toolbar's search and Ctrl+Shift+A fitted every grid. The shortcuts now act only when focus is inside that grid's wrapper
- **pivot** — A dimension name containing `]` was read only up to the first bracket (`dimOf`), so its formats and labels were attached to the wrong dimension; it now uses the same `]]`-aware parser as `elementOf`
- **pivot** — Any formatted string with a colon as its second character (`A:B`, `1:30`) was treated as a TM1 type prefix and lost its first two characters. Only known type letters (`c`, `n`, `s`), and only for a numeric cell, are stripped now
- **pivot** — A rejected immediate write restored `cell.v` but not `cell.d`, so the number TM1 refused stayed on screen until the next data load. The error branch now restores the old display text too; the jsdom edit test asserts it
- **tm1 client / git release** — TM1 keys built with `encodeURIComponent` left a literal apostrophe unescaped, so a cube, dimension, subset, view, chore or process whose name contained `'` could break the OData key in a release check (and in temporary process deletes). Every TM1 key interpolation now uses `odataKey`; a test scans `server.js`, `core/**` and the MCP tools for the old pattern
- **views** — `executeViewWithSuppression` PATCHed `SuppressEmptyRows`/`SuppressEmptyColumns` on the saved view before executing it, so a read changed the view. Its only caller (`/api/view/execute-suppressed`) was unreachable and was removed in the dead-code step, together with the method; the live View Editor suppresses in its MDX/client-side grid instead
- **files** — Downloading a document content built a PAW-only URL in the route, so it failed on a direct connection and ignored the v11 `.blob` / `Document/Content` shape. The route now calls `TM1Client.downloadFile`, which asks the adapter for binary data and uses the existing v11/v12 content address

### 2026-11-15

- **dimensions** — Filtering the Dimension Editor's Tree showed nothing when the matches were children (e.g. "ENG" on WFP Cost Centre): the filter removed their parents, so they had nothing to hang from. The Tree now keeps the parents above each match and opens all the way down to it
- **dimensions** — The Dimension Editor had two element filters: one top right (Tree and Flat only) and a second, with its own subset picker, inside the Attrs view, where the top-right one did nothing. It now has one element filter, top right, for Tree, Flat and Attrs; the subset pickers are gone, and the filter hides in Grid, which applies every row
- **pivot** — The column (and row) totals position did nothing when a subset skipped levels, e.g. "2026 Quarters + FY" (the halves left out): FY wasn't seen as the quarters' total. A total whose lower levels are in the view now moves before or after them with the toggle; the members stay side by side, no new tree
- **pivot** — A view opened after a page reload showed its rows collapsed: the data arrived before the dimension trees, the grid showed each dimension as a plain list with nothing to open, and when the tree came the member count was the same, so it kept "nothing open". A dimension whose tree arrives now starts open, as on a first load
- **pivot** — Column widths snapped back after dragging: the view handed the grid a new row-names list on every redraw, which rebuilt the columns at the last saved widths, and a width was only saved on release. The grid now keeps the width while dragging, and the view passes the same list until its rows change
- **pivot** — "Expand all levels below" did nothing on a view: it always asked TM1 again, and when the members below were already loaded nothing new came back, so nothing opened. It now opens what's loaded straight away and fetches only what's missing. A total opened by fetching on an inner row or column dimension (Expand, Expand all levels below, Expand this level for all) also stayed closed; the grid now opens it under the right outer member. Also fixes the Lens grids
- **admin** — Removed the Admin → Transaction log tab: it repeated the view toolbar's Log, which has the same time-window picker; the log is now opened from the view (and from the rule trace and Rule Lens)
- **views / rules** — The Fire Feeders button (view toolbar and Rules editor) called `tm1.CheckFeedersForRules`, which TM1 v11 doesn't have, so it only ever said "not supported", and its promised amber highlight of unfed cells was never built; removed, with its server route. Feeders already fire on data entry and are recomputed when rules are saved

### 2026-11-09

- **chores** — Saving a chore in the Chore Editor added its steps again instead of replacing them (TM1 v11 appends Tasks on a PATCH), so every save duplicated the steps; the save now removes the old steps first, then writes the list
- **cube-map** — The Cube Map froze while the list of Lens processes loaded: an empty default made on every render re-ran the map build each time; it now uses one shared empty value
- **cube-map** — The full map opened zoomed in instead of fitted (a second automatic fit, meant for the Runbook, used a minimum zoom); every rebuild of the map now fits it to the screen
- **cube-map** — After closing the player, a stale run could still leave one process ringed amber and the rest of the map greyed; playback highlighting is now shown only while the player is open
- **cube-map** — Opening a TI from the Runbook closed the Runbook panel, so there was no way back to the steps; the panel's open state now survives the side-by-side split
- **cube-map** — Closing and reopening a Cube Map tab restored the last phase focus, so a static runbook map came back looking held; a closed tab now drops its saved session
- **cube-map** — The map lost its saved place when opening a tab; it now saves before opening and returns to the same place
- **cube-map** — Clicking a cube's dimension dropped the current trace and selection and filtered the whole model; it now narrows the current trace, shows the dimension in the thread, and Back removes it
- **transaction-log** — The old fallback scanned up to 200,000 rows and concurrent searches could exhaust the TM1 server; reads are now a recent window capped at 5,000 rows with no fallback, and a repeat search joins the running one

### 2026-11-06

- **rules** — An older CheckRules response could finish after a corrected buffer passed and put the red squiggle back; only the newest check may now write markers
- **ti** — The Debug capture condition was never sent by the client, so every breakpoint was logged regardless of the condition; it now travels with the run
- **ti** — The debug watch picker needed a second click on `+` after choosing a variable; selecting it (or Enter on the highlighted item) now adds the watch immediately with its real type
- **ti** — Debug runs returned nothing when the Prolog started with a `#Region`/comment: the hit counter was prefixed onto line 1 and made the instrumented copy invalid TI. The initialiser is now on its own line, and an Aborted/HasMinorErrors status surfaces the process error log
- **ti** — Watching a variable that does not exist in the process (e.g. `vStart` instead of `sStart`) aborted the debug copy silently; the debugger now refuses unknown watches and names them
- **ti** — The function picker stripped Monaco placeholders, so Tab stayed in the first argument; snippets now insert through Monaco's snippet controller and tab through value → cube → elements
- **ti** — Selecting a cube in CellPutN/S, CellGetN/S or CellIncrementN now fills the cube's dimensions with matching TI variables (vVersion, vPosition, vEmployee) or empty-string placeholders, leaving the final element for selection
- **ti** — CellPutN/CellGetN element completion looked for the cube in argument 0; CellPut has a value first, so no measures appeared. It now uses the right argument and offers the target dimension's elements
- **ti** — The function picker showed catalog keys (`CELLPUTN`) while autocomplete inserted `CellPutN`; picker names now resolve through the Naming Dictionary, and CellGetN/CellGetS are CamelCase
- **view** — A very large view could freeze the browser while the grid was built; views over 5,000 rows now ask before drawing

### 2026-11-05

- **ti** — Selecting a cube in CellPutN/CellGetN appended a `)` after the cube and stranded `, elements);`; cube completion now leaves the element argument inside the call
- **ti** — The toolbar's Insert datasource block wrote the REST API's type names (`'TM1CubeView'`, `'ASCII'`, `DataSourceView`) instead of the names TI uses (`'VIEW'`, `'CHARACTERDELIMITED'`, `DatasourceCubeview`), so the inserted lines didn't set the datasource; the button is removed — the Datasource bar sets the datasource
- **ti** — The Debug panel said watches are captured at the end of each section; they are only captured at breakpoints, and the hint now says so
- **ti** — The ODBC datasource preview failed for a query with `?pName?` parameters; they are now filled in from the parameters' default values, as TM1 does

### 2026-11-02

- **ti** — A breakpoint in the Data section made Debug Run crawl past the 2-minute timeout on a large view (every record appended to one growing log); captures now stop after the first 50 hits and the run continues at normal speed
- **ti** — Debug Run captured nothing for a process whose work is in the Data section; the temporary debug copy was made without the datasource and its variables, so the Data section never ran
- **ti** — Opening the Datasource bar of a process with a cube-view datasource crashed the IDE (the Datasource Block dialog too, once a cube was picked); the view list was given view records instead of names
- **ti** — Saving warned "Cube … does not exist" for values like `'closed'`; the reference check read the first argument of CellPutS/CellPutN as the cube, but there the cube is the second
- **ti** — Collapse/Expand applied to one section but the button kept its state when switching to another; each section now remembers its own
- **view / rules** — The cell Trace panel (cube view right-click, and the Rules editor's Trace) was lost on a tab switch; it now keeps the cell, the drill path and the result
- **sql** — The SQL tab lost its query, connection, parameter values and results on a tab switch

### 2026-11-01

- **cube-map** — The drill trail lost steps: revisiting a cube cut the trail back to it, arriving from the Rules editor appended to the last visit's trail so Back could land on the full map, and after returning to the full map it could stop recording until a refresh; the trail now works like browser history
- **cube-map** — Clicks right after Back were often ignored on a large focus; Back ran a second camera move that slid nodes under the pointer so clicks read as drags, and a click may now move up to 5px
- **rules** — An unclosed string was reported on a later line, and cascading warnings buried TM1's real syntax error; the first line ending with an open string is reported, and static findings after TM1's first error are hidden
- **rules** — A comment inside a multi-line rule hid the statement's semicolon, giving a false "missing semicolon" warning that moved when lines were added; comments are stripped before checking, and static warnings show amber, not red

## October 2026

### 2026-10-30

- **ci** — Tests failed on Node 22: `node --test tests` is rejected there; the test files are now listed explicitly
- **ci** — The attribute-grid width test could not replace Node 22's getter-only `navigator`, and a release-package test read a gitignored folder; globals are now defined properly and that test skips when the package is absent

### 2026-10-27

- **cube-map** — Playback and focus state was lost when switching tabs or splitting; map scope, phase, visibility, zoom and deep links now restore, and deep links fire once
- **cube-map** — Focused-map visibility controls and the right-hand trace controls disagreed; Rules / Feeders / All TI now drive one trace-kind state, and TI/dimensions hide correctly
- **rules** — Rule lineage disappeared when the pane was split or the tab switched; the editor now saves and restores the lineage session
- **transaction-log** — The log grid was narrow and crushed its columns; it now fills the pane, keeps cells on one line, adds the cell column and cube heading, filters by text and user, and opens without a split

### 2026-10-26

- **ide** — Opening a TI process marked it dirty immediately; opening no longer changes the process
- **dimension-editor** — Dragging an attribute column wider snapped back; the width now persists per browser
- **core-ti** — `}IDE.Version.Copy` now skips rule-owned cells, fails on any cube failure, refuses a static copy outside Non-Calculating, and ends without `ProcessQuit`
- **deploy** — Bedrock objects are no longer shipped; recalculation is scoped to the version being changed

### 2026-10-25

- **pivot** — Freeze top copied the first row instead of pinning it, and unfreezing left the copy; it now moves the row back
- **lenses** — Hiring Plan history could report changes that never happened, and cutoff/plan end were read from the page; TI now reads them from the model

### 2026-10-24

- **view-editor** — An ALT H pill lost its amber hierarchy label when shown on the grid
- **view-editor** — Moving a dimension to Filter could leave the grid blank; it now keeps the member it was showing
- **pivot** — Opening one total closed the others, and indents/arrows did not redraw; totals now stay open and render correctly
- **subsets** — ALT H subsets never listed, opened or saved because the subset routes dropped the hierarchy; the routes now pass it
- **mcp** — `reprocess_feeders` did nothing on v11 (no REST `ProcessFeeders`); it now runs a temporary TI with `CubeProcessFeeders`
- **metadata** — Metadata tabs were empty and a save wiped the procedure because the code used `MetadataSource`; it now uses TM1's `MetadataProcedure`
- **mcp** — Write answers could not be parsed when the server label came after the JSON; the label is now a trailing block
- **mcp** — The MCP used a hard-coded default server instead of the IDE's selected server; it now follows the selected server

### 2026-10-23

- **tests** — `npm test` could run live TM1 scripts; it is now scoped to `tests/`
- **deploy** — WFP_Lab test objects could be packaged and deployed; they are now always excluded

### 2026-10-22

- **sessions** — Expanding Threads on v11 failed the whole request (`CurrentThread` 400); threads now expand through Session attributes
- **catalog** — `ConsolidateChildren` was documented and tested with one dimension; it accepts one or more dimension names

### 2026-10-21

- **lens-kit** — History omitted cell notes; it now shows "added a note" with a Notes filter

### 2026-10-16

- **mcp** — Read-only was opt-in; every server is now read-only unless `MCP_MODE=build` is set

### 2026-10-15

- **mcp** — Masking a member's value still exposed its parents; parents and passwords are now masked, read-audit retention is enforced, and read-only deploy checks require named targets
- **viewfinder** — Approve/Reopen in card layout did nothing because it checked a grid that does not exist; cards now act on their line
- **viewfinder** — Card layout stayed on "Loading…" after drawing; it now clears
- **viewfinder** — The line-item form showed calculated fields as empty lines and left asset type unnamed; only typed lines show and asset type is its own column
- **lens-store** — A Lens could not be saved on a model template; model templates are now accepted

### 2026-10-14

- **model-store** — Model writes used the server's admin account instead of the signed-in caller; they now use the caller's connection
- **lenses** — A refused text write showed TM1's `StringCellUpdateError`; it now explains the cell in plain words
- **lenses** — Text writes could go into numeric cells and number writes into text cells; each now stays in its own cell type, including conflict checks

### 2026-10-13

- **lens app** — The hover preview script did not parse because regex escapes were lost in the server template; it now parses and has a test
- **lens-kit** — A read-only watcher's grid had no cursor outline or unsaved-typing tint; read-only cells now show both
- **lens-kit** — A previous cell outline stayed after focus moved; every style now sets every key
- **lens-kit** — "Still editing?" appeared immediately because inline display overrode `hidden`; it now waits
- **lenses** — Presence showed more than one avatar per person and dead connections lingered; one avatar per person and faster cleanup
- **lenses** — A failed editing check could leave the grid hidden, and the toolkit was cached for an hour; failures no longer hide the grid and the cache is short

### 2026-10-12

- **users** — New users were created with no password because add and set-password were one run; they are now separate runs
- **lenses** — TM1 write refusals surfaced raw errors; they now read in plain English with the TM1 code kept
- **lens app** — Sign-in did not verify every step; the frame is sandboxed, account lock-out is guarded, errors are cleared, and sign-out returns to sign-in

### 2026-10-11

- **lens app** — The preview frame was rendered with `srcdoc` and blocked; it is now a real URL
- **lens app** — `/api/lens/meta` was captured by `/api/lens/:name`; the meta route now wins and the `LENS_CONFIG` override works
- **lenses** — The save check ran a query fragment built at runtime; it now skips fragments instead of failing
- **auth** — An ended IDE session left screens open and a server sign-in did not reload them; both are now handled
- **lenses** — A reply meant for an earlier preview page could answer the next one; replies are now tied to their page

### 2026-10-10

- **change-sets** — After signing in to a server as a different user, the change-set bar kept showing the previous user's change set and hid "start a change set"; it now follows whoever is signed in to that server
- **change-sets** — User names were matched case-sensitively ("JDLove" vs "jdlove"), so one person's change sets could split; matching is now case-insensitive and the bar shows who you are on that server
- **read-only** — Saving on a read-only server first asked for a change set, then failed with no message; it now refuses straight away with a clear read-only message
- **read-only** — The IDE let you start a change set on a read-only server (the MCP already refused); now refused
- **read-only** — The list of read-only servers loaded only once at page load (before sign-in), and a failed load was reused; it now loads when needed and retries
- **read-only** — Marking PROD read-only also blocked approved deploys; read-only now means no direct edits, while approved deploys still go through
- **deploy** — A deploy shipped everything on DEV, not just the change set; a release now contains exactly the change set's objects, enforced on the server
- **deploy** — The approval check could pass for a different commit from the one being pulled; the approved and incoming commits are now compared, and the deploy refuses if they can't be
- **deploy** — Approvals are stored under short commit IDs, so a lookup with a full ID missed them; short and full IDs now match (7+ characters)
- **deploy** — First-time setup could run against a read-only or already-deployed server, and Promote could write to a read-only server or to itself; both refused
- **deploy** — The GitHub token was masked only at its first occurrence in error messages; every occurrence is now masked
- **deploy** — A server error showed in the deploy screen as a confusing "not JSON" failure; the real message is now shown
- **release** — Subsets and views never reached PROD (TM1 Git's pull has no operation for them); they are now applied from the release after the pull and checked
- **release** — MDX views lost their query in a release; the query file now travels with the view and is checked on arrival
- **release** — Subsets with the same name on different dimensions (and views on different cubes) could be confused; they are now identified by their parent
- **release** — After a deploy, chores were checked as if they were processes; they are now checked as chores
- **release** — A subset or view that failed to apply, or an object that didn't arrive, still showed the deploy as OK; it is now marked failed
- **release** — TM1 refuses branch names containing `/` (`release/PROD`); releases now use `release-<target>`, and Approve is blocked when the pull plan fails
- **release** — "Skip" lines in the pull plan were counted as changes, wrongly refusing a valid release; they are now ignored

### 2026-10-09

- **sessions** — The Sessions Monitor showed change sets instead of TM1 sessions (two routes shared one address); TM1 sessions now have their own
- **sql** — Saving an edited SQL connection without retyping the password stored the `••••••••` mask as the password; the mask now means "keep the stored one"
- **rules** — The "`)` inside brackets — did you mean `]`?" check never fired; it now reports a `)` that closes a `[`
- **mcp** — The MCP could change servers marked read-only; writes there are now refused, as the IDE already did
- **tests** — `npm test` failed on Node 22; fixed

### 2026-10-07

- **change-sets** — Adding an element was recorded under the element's name instead of its dimension, so later steps listed a "dimension" that didn't exist
- **change-sets** — Starting a change set from the deploy screen didn't refresh the Change Sets panel
- **change-sets** — Review flagged the change set's own objects as "outside this change set"
- **change-sets** — Tests added through the MCP were linked to the newest open change set on the server instead of the author's own
- **deploy** — The deploy screen closed on a stray click outside it, and jumped past the deploy result before you could read it
- **subset editor** — Showed no member count, which hid that a subset on PROD had lost 36 members; the count is now shown
- **deploy** — Hardening before the TM1 Git deploy was released (several fixes, 6–7 Oct): the approval gate is enforced on the server and bound to the exact commit; Revert needs an approval and restores from the approved commit, not live DEV; deletes and attribute values are limited to the change set (PROD-only objects and PROD-maintained attributes are left alone); the old unprotected deploy routes are retired; Close runs its tests on the server; a stuck deploy lock can be cleared

### 2026-10-05

- **view** — Saving a native view with a title that had no selected member stored `Selected: null`, which TM1 Git can't pull back in (the pull rejects the view). The save now picks the hierarchy's default member as the selection, leaves the title's subset exactly as set, and stops the save if no member can be found
- **git-drift** — The drift check compared PROD against the wrong commit: TM1's `DeployedCommit` is overwritten by every git operation, including PROD's own push to `prod-live`, so the check compared `prod-live` against itself. The IDE now records the commit it actually deployed for each server and checks drift against that

### 2026-10-04

- **chore** — The editor read/wrote `Steps`, but TM1 stores chore steps as `Tasks` — an existing chore opened with no usable step and every save was rejected
- **chore** — A task `Ordinal` property is rejected on v11 ("Unrecognized ChoreTask property"); task order now follows array position
- **chore** — Frequency was sent as an object; TM1 expects an ISO duration string, and a zero duration is invalid (`SystemValueInvalid`) — the editor now requires a repeat frequency
- **chore** — `StartTime` lacked the UTC `Z` (it's an `Edm.DateTimeOffset`) and the required `DSTSensitive` was omitted
- **chore** — Process binds used `encodeURIComponent`, so a spaced name like "CON Save All" saved as `Processes('CON%20Save%20All')` and could hang the save indefinitely
- **chore** — `cancelThread` used the Jobs action `tm1.Cancel`; threads need `tm1.CancelOperation`
- **chore** — The process-usage scan and the deploy risk check read `Steps`, so they silently missed every chore step on v11
- **auth** — One login was reused for every TM1 server; a server with a different password rejected it and repeated rejections could lock the account (`MaximumLoginAttempts`). Each server now has its own login and a rejected password is never retried
- **auth** — Every request opened a new TM1 session (538 found left open on one server); sessions are now reused per server and closed on sign-out
- **auth** — Direct CAM sign-in sent the namespace in a non-standard header; now IBM's documented `CAMNamespace` format (as TM1py)
- **auth** — A failed IDE sign-in reset the page and wiped the error message, so it looked like nothing happened
- **auth** — Some screens called the API without the session token (e.g. the server version badge never appeared)
- **auth** — The first request after signing out of a server could fail with "socket hang up" (closed connection reused)
- **user-management** — Acted on the login server instead of the server selected in the IDE (a password reset could hit the wrong server)
- **user-management** — Showed an empty list when not signed in to the server; now says so, with a Sign in button
- **assertions** — Reading and writing documents in a v11 server's Applications area failed (v11 needs the `.blob` id and `/Document/Content`)
- **assertions** — An empty or damaged stored assertions file was treated as "no assertions", so change-set and deploy checks passed silently; it now fails loudly
- **assertions** — Errors creating the stored assertions file were swallowed and resurfaced as a misleading "not found"
- **assertions** — Adding or removing an assertion on a server whose tests live in the model always failed: v11 answers "document already exists" with error 226, which wasn't recognised. The document is now checked for before creating it
- **cube-map** — Show contextual dimensions in module/cube focus graphs

### 2026-10-03

- **cube-map** — Case-insensitive module/group keys (prefix casing variants unify)
- **cube-map** — P3 strip comments in TI/rules scanner (no phantom edges)
- **cube-map** — Configurable group regex, minimap toggle, focus crash fix; TI #Region fixes
- **ti** — #Region folding, outline and Regions menu in the TI editor; lint fixes

### 2026-10-02

- **lint** — Ignore commas inside rule area references


## September 2026

### 2026-09-24

- **search** — Don't crash the app when Find & Replace runs
- **server** — Unblock process search; make sessions optional for saves
- **editor** — Render the suggest widget at the cursor and populate the cube list immediately

### 2026-09-23

- **editor** — Let Monaco widgets escape the split-panel clip
- **editor** — Add top padding so hover tooltips render above the first line instead of clipping at the pane edge
- **editor** — Render Monaco widgets in document.body — tooltips were clipped by the nested-split panel's overflow-hidden
- **editor** — Raise Monaco overlay z-index to 9999 — hover/suggest tooltips were rendering beneath the pane edge

### 2026-09-22

- **validator** — TI static validator false positives
- **editor** — Register each Monaco completion provider once — no duplicates

### 2026-09-21

- **editor** — Close a tab in the correct pane when it is mirrored
- **editor** — Closing a mirrored tab no longer kills it in other panes
- **editor** — Revert provider dispose-on-unmount — broke autocomplete
- **snippets** — Restore full snippet panel (reference list shows everything)
- **editor** — Ctrl+/ block comment actually works now
- **rules** — Restore missing cube fetch in save route

### 2026-09-20

- **editor** — Function names now autocomplete inside argument positions
- **editor** — Close quotes on in-quote completions; statements complete as 'NAME;'
- **editor** — Duplicate autocomplete suggestions from provider accumulation
- **trace** — Show [Base] and DB values on the first screen
- **trace** — Strip N:/C:/S: qualifier + ; so expressions parse, render conditions
- **trace** — Maximum call stack from operand parser recursion
- **trace** — Error boundary around trace body so drill crashes are visible
- **grid** — Bold headers on rows — class was shadowed by Tint
- **grid** — Bold headers now applies to the row headings too
- **grid** — Row-label cells (pinned-left member column) now tint with headings
- **grid** — Header tint now reaches row headings (pinned-left headers)
- **grid** — Number format toggle now works on the View pivot
- **grid** — Zero cells with a format no longer show server's 0.00
- **grid** — TM1 number format '1,000' no longer misrenders as '10'
- **grid** — Consolidation emphasis toggle now applies on the View pivot
- **grid** — Zebra striping via theme oddRowBackgroundColor
- **grid** — Appearance settings now apply immediately
- **grid** — Freeze/unfreeze crash — set pinned rows via API, not prop
- **grid** — Unfreeze crash on View pivot — drop getRowId
- **grid** — Freeze-top crash on the View pivot grid

### 2026-09-19

- **catalog** — Subset-name completion, fix SubsetCreate arity, add 2 missing real functions
- **ti-editor** — Remove the whole-catalog Validate button
- **editor** — Stop stale suggestion widget on '('; remove the Patterns feature
- **autocomplete** — Fix broken cube expansion, add area-type + attribute + nested-function completion
- **snippets** — Trim Rules snippet library to verified-correct entries only

### 2026-09-18

- **editors** — Disable Monaco's word-based suggestions in Rules/TI/MDX editors

### 2026-09-17

- **catalog** — Remove remaining GetCurrentUser references missed in the first pass
- **catalog** — Add automated live-validation script; fix a real bug it found immediately
- **catalog** — Remove fictional entries from the casing dictionary, rule tracker, and dead-reference scanners
- **ti** — Remove fictional functions from the debugger simulator, snippets, and pattern generator
- **validators** — Remove TM1_FUNCTIONS fallback and the fictional allowlist
- **catalog** — Remove the second, competing Monaco completion provider

### 2026-09-16

- **docs** — Restore Postman collection to docs/, un-break README link
- **tm1-client** — Stop corrupting Numeric process parameters and dropping Variables

### 2026-09-13

- **views** — Resolve named-subset axis dimension at the source, kill false drift

### 2026-09-12

- **change-sets** — Deployed-session detection using baseline position, not approval session-id
- **deploy-history** — Dimension structural signature, stray 0, misleading bracket, silent gap
- **deploy-ui** — Diff buttons inside Deploy Center actually open a diff
- **deploy-ui** — Import Package now only lists actual imports

### 2026-09-09

- **validator** — False "Unclosed string" on comment apostrophes
- **ui** — Guard the "close change set" control against misclicks
- **view** — Persist suppress-empty and totals-position across reopen
- **deploy** — Drift check for native views compared incompatible shapes
- **change-sets** — Close the Change Sets panel when opening a deploy/release tab

### 2026-09-08

- **subset** — SaveStaticSubset replaces members instead of appending (v11)
- **deploy** — Drift check reads static-subset members; deployer removes dropped elements
- **security · direct-v11** — Add tls "chain-only" mode for the stock IBM TM1 cert
- **security · direct-v11** — Verify TM1 TLS certificates instead of disabling globally
- **security** — Adopt local single-user model (loopback bind, login throttle, token idle expiry)
- **deploy** — DeploySubset replaces static members instead of appending

### 2026-09-07

- **deploy** — Package static subset MEMBERS, not an empty list
- **deploy** — Rules risk check false-BLOCKER on package-added elements
- **deploy** — Rules diff false-DRIFT on MCP-authored rules
- **deploy** — V11 API compatibility + package correctness

### 2026-09-06

- **deploy** — Risk check no longer blocks on deps the package itself creates
- **deploy** — Drift check prefers the target's own baseline over the package-bundled one

### 2026-09-04

- **deploy** — Target dropdown was rendering blank options
- **deploy** — Wire the Approve and Results screens to real data + archive

### 2026-09-01

- **fix** — ViewEditor crash and c:/b: format prefix display bugs


## June 2026

### 2026-06-22

- **docs** — Comprehensive auth section + fix PAW book-usage for direct-v11

### 2026-06-21

- **fix** — Full auth header sweep + stuck loading toasts + alias display
- **fix** — Diff icon emerald in DeployHistory
- **fix** — Diff icon colour, toast dedup, Format attr docs, alias convert guard
- **fix** — Restore TraceSidePanel drill-down trace + strip cell right-click to Trace only

### 2026-06-19

- **fix** — Expand TI validator allowlist + add ProcessError guard after attr delete
- **fix** — Use DimensionElementDelete on }ElementAttributes_ to delete attr — DimensionElementAttributeDelete does not exist in TM1 TI
- **fix** — Attr-select filter handles full TM1 type names (String/Alias not S/A)

### 2026-06-16

- **docs** — Connection architecture design + PAW_LOGIN_SERVER fix
- **fix** — Use REST API for user creation instead of TI, add multi-user login docs

### 2026-06-14

- **fix** — Skip suppressed rows in HierarchyGrid cartesian product
- **fix** — Zero suppression for native views with string measures

### 2026-06-10

- **fix** — Include pages (filter) axis dims in format attr lookup
- **fix** — Format attribute reading fails when TM1 returns Value:null for string cells
- **fix** — Format attribute lookup broken by alias substitution

### 2026-06-02

- MDX Editor U[date and Bug Fix ]


## May 2026

### 2026-05-30

- **Debugger** — Fix parser for concatenated capture blocks, document String param type bug

### 2026-05-29

- TI Debugger: breakpoint injection, variable watch capture, save fix

### 2026-05-28

- MDX Builder: editable view MDX editor, time series dim picker + subset patterns, * crossjoin, fix double braces

### 2026-05-23

- **feat** — Format document, show in tree, stale rules cache fix

### 2026-05-22

- Fix view type detection — check MDX property instead of @odata.type
- Fix MDX parser to support ON 0 / ON 1 axis notation from PAW
- Fix server crash on native view  fallback
- Fix getView to expand subset definitions in native views
- Fix view loading to preserve native view subset definitions
- Fix ViewEditor MDX subset syntax and zero value display

### 2026-05-20

- **fix** — Wrap ghost element in array when calling onAdd
- **fix** — Σ forces flat list (only place totals-at-bottom makes visual sense)
- **fix** — Σ toggles totals-at-bottom without forcing flat list
- **fix** — Σ switches to flat list so consolidated-at-bottom is visible
- **refactor** — Clean up SubsetVisualEditor — remove dead code, fix Σ toggle
- **fix** — Σ toggle bypasses tree view to show sorted flat list
- **fix** — Σ toggle pushes consolidated elements to bottom of subset list
- **fix** — Subset tree expandable consolidations + compact tab bar with hide toggle
- **fix** — change_log.js crashed on a fresh clone: it opened data/change_log.db without creating the git-ignored data/ folder (first IDE start, and CI). Now creates it. (17 Nov 2026)
