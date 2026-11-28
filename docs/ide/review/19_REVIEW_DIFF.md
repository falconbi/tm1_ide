# 19 — Review shows the diff again

**Date:** 28 Nov 2026 · **For:** OpenCode · **Size:** small · **Writes to TM1:** nothing

## The problem

The old deploy wizard (`DeployWizard.jsx`, before commit `a4dbc83`, 22 Nov) had a **View change**
link on each changed object. It opened `DiffViewerModal` with the change set's recorded before and
after. The two-phase flow replaced the wizard and the link was not carried over.

Right now:

- `DeployFlow.jsx` imports `DiffViewerModal` and renders it (line ~906), but nothing calls
  `setDiffEntry(...)`. Dead code.
- `ChangeLogPanel.jsx` has the same leftover (line ~614): rendered, never opened.
- Only `ObjectHistoryPanel.jsx` (inside the editors) still opens a diff.

The old diff was also weak for dimensions: anything that wasn't rules, a process, a subset or a view
was shown as raw JSON.

## What to build

### 1. Review: a "View change" link on every object the release ships

In the Review step (`STEP.review`), each row in `release.included` gets a **View change** link on
the right.

The diff compares **the two files in Git**, not the change set's records:

| Side | What it is | Where it comes from |
|---|---|---|
| Left: **PROD Live** | the target's file as the check read it | `live-<target>`, at the commit Check PROD used |
| Right: **Release** | the file TM1 Git on the target will pull | the release commit on `release-<target>` |

So the developer sees exactly what the pull will change on the target, including what the release
kept from the target (e.g. `Prod New Starter`).

- A new object: left side reads `Not on <target>`.
- An object the release deletes: right side reads `Removed by this release`.
- A dimension shows one diff per hierarchy file it touches.

### 2. A server route that reads the two files

`GET /api/deploy/git/object-diff?target=<server>&type=<type>&name=<name>`, in `routes/deploy.js`.

- It reads both files from the repo with `git show <commit>:<path>`, using the same repo helper
  and temporary clone that Build Release already uses. It doesn't add a second way to reach Git.
- It uses the commits the flow already holds (release commit and the live commit from the check).
  Pass them in the query if the server can't find them from the deploy state.
- It returns `{ before, after, files: [{ path, before, after }], summary }`. For a dimension,
  `summary` is the readable part in section 3.
- Read-only. `gateReadOnly` isn't needed because it writes nothing. Failure goes through `fail(res, e)`.

### 3. Dimensions shown in words, not JSON

A pure helper in `shared/` (CJS `.cjs` with a thin `.js` ESM re-export, like `shared/catalog-arity.*`)
compares two hierarchy files and returns, per hierarchy:

- elements added (name, type)
- elements removed
- elements whose type changes (from → to)
- links added (`child under parent, weight w`)
- links removed
- links whose weight changes

The modal shows this list first, with a **Show the files** toggle for the raw side-by-side file diff.

Rules, processes, subsets and views keep the side-by-side text diff (Monaco `DiffEditor`, language
as `DiffViewerModal` already picks it).

### 4. Reuse `DiffViewerModal`

Extend it to accept before/after text (and an optional dimension summary) directly, alongside today's
`entry` shape. Don't write a second diff modal.

Keep the existing model-disposal fix in it (the comment about `TextModel got disposed`).

### 5. The two dead leftovers

- `DeployFlow.jsx`: the existing `diffEntry` state becomes the Review link's state. No dead copy.
- `ChangeLogPanel.jsx`: put **View change** back on each recorded entry in an expanded change set
  row (the entry's own `before_state`/`after_state`, as the old wizard did; "no diff recorded" when
  there's none). Or, if that doesn't fit the panel, remove the dead modal. Say which you did.

## Expected, on the lab example

Change set **Contract staff rollup**, target `TM1_Test_PROD`. Review → `dimension WFP Employee` →
**View change** shows, for hierarchy `WFP Employee`:

- element added: `Contract Staff` (consolidated)
- links added: `E10016 under Contract Staff, weight 1`, `E10022 under Contract Staff, weight 1`
- nothing removed. `Prod New Starter` is on both sides, so it doesn't appear.

## Tests

- The dimension summary helper, against the example above: one add, two links, no removals.
- A type change and a weight change each show up.
- The route with a fake git: both sides, new object (no left), deleted object (no right).
- `tests/client-no-direct-fetch.test.js` still passes: the client calls the route through `lib/api.js`.

Rebuild the frontend with `cd client && npm run build` (writes `static/`). Don't copy from
`client/dist`.

## Done means

- Every object in Review has a working **View change** link.
- A dimension reads as a list of element and link changes, with the files one click away.
- No dead `DiffViewerModal` renders are left.
- Add a line to `docs/video/DEPLOY_SCREENS.md` §6 (Review) naming the link and what it shows.
- Report what you built and the test results. James restarts the backend himself.
