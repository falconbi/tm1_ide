# Handover for Claude — since 25 November

Written 27 Nov 2026. Plain English. Nothing here changes code.

---

## 1. Decisions James made since 25 Nov

- **Setup writes the target's own model; nothing is pulled onto it.** His words: "that is backward".
  PROD's starting point is PROD, not a copy of DEV. No first pull, no typed sentence.
- **DEV is cloned from PROD**, not "restore PROD's backup over a server".
- **Sync DEV is separate, admin only, and refuses while any change set is open.** It is for working
  with PROD's changes on DEV; it is never on the path to PROD.
- **Catch-up is removed**, with its wizard. A target is brought level by releasing its sets in order.
- **TEST is a rehearsal and a cycle**: re-clone from PROD before each cycle; the cycle closes when a
  set in it reaches PROD.
- **One change set per deploy, one deploy per target at a time**, with the lock in the target's model
  so every IDE sees it.
- **A release starts from the target's own copy for data objects** and applies the change set's
  records. Code comes from DEV and still blocks.
- **Recovery is a restore from the backup the deploy took**, then point Git at that backup's tag.
  Return to last release is gone.
- **A deploy ends with a person's sign-off**, from the Change Sets row.
- **Model health: logic on DEV, quality only on a target.** Only a failing logic check makes the
  model unhealthy.
- **A TI run on DEV needs an open change set**, and what it changes is recorded.
- **Long is fine for the guide.** Completeness over brevity.
- **Chores changed on the target are kept**, not stopped (Decision 1, 27 Nov). The check names the chore and
  shows schedule and steps before and after. It stops only when the set also changed the same chore, or
  when a step runs a process the release deletes.
- **Attribute values: only what the change set recorded**, from an IDE edit or a TI run. No list of
  approved attributes (Decision 2, 27 Nov).

## 2. Changes to `16_DEPLOY_AGAIN.md` since 25 Nov

All asked for by James, mostly through the 26 Nov next-build request.

- **Part Q — after the deploy** (added 26 Nov): reprocess feeders on the target, run DEV's tests
  against it, and the developer sign-off. "Finished" was not "worked".
- **Part F.1/F.2**: a run needs an open set; objects a run creates under a run-time name are
  captured. TI work was leaving objects unowned.
- **Part E.1/E.3**: sync refuses while a set is open; clashes with a developer's recorded change show
  both values. A sync moves the ground under work in progress.
- **Part B.2, C.1, J**: the `attrs-<server>` branch, the target writing its own objects, restore from
  backup. Attributes are not in TM1 Git; the first pull was backwards; a rollback lost data.
- **Part L / K**: the TEST cycle, and the guard on restoring or re-cloning DEV.
- **Part N.6**: catch-up retired (25 Nov).
- **"Every index must find its files"** (26 Nov), and the open question about a pull and a cube's view
  index.

## 3. Code beyond Fixes 1–12

- **Release built from the target's live copy.** `core/git-release.js` carries the target's changed
  data files; `core/git-deploy.js` no longer refuses a subset or view changed on both sides when the
  set does not own it. Fixes a set rolling back a dimension it never mentioned.
- **Catch-up removed** from release, deploy, covering, the client and its tests.
- **TI capture sweep** in `core/process-capture.js`: every model dimension the process text does not
  name is diffed too (elements and edges, about 0.1 s for 35), so run-time names are recorded.
- **Model health scopes** in `core/model-health.js` and `ModelHealth.jsx`: logic on DEV, all checks on
  a target, counts split by scope.
- **Deploy screen**: draggable window; backdrop closes only on a real click (a drag used to close it);
  "already closed" treated as closed; a link to the failing checks; step 2 states what it reads and
  does not write; drift reads "changed since the deploy on <date> (<commit>)".
- **Chore decisions** (`core/pre-deploy.js`, `core/git-release.js`, `core/git-drift.js`): the target's
  chore is described before and after, kept, and stopped only in the two cases above; the release also
  stops when both sides changed it. Tests in `tests/pre-deploy-chore.test.js`.
- **Error boundary** (`client/src/components/ErrorBoundary.jsx`), so a crash names the cause.
- **Docs**: new `docs/deploy/PROCESS_RUN_CAPTURE.md`; `DEPLOY_LIFECYCLE.md` updated; the README deploy
  note cut to three paragraphs plus pointers.

## 4. The lab: what ran, and where it is

- **T1** (a dimension change) deployed cleanly on 26 Nov.
- **T2** (PROD held two elements DEV did not) was refused at Review, because the release would have
  replaced PROD's copy of that dimension. That refusal exposed the design gap above; after the
  change it deployed and PROD kept both elements.
- **B1/B2/B3** (a feeder fix) failed twice: the release was built from a commit made before the fix,
  then the rules carried a feeder that read another cube, which TM1 rejects. With one valid feeder
  the three model bugs went (benefits 2,400, bonus 200, severance 5,640) and logic checks went from
  33/36 to 36/36.

**Now**

- **DEV**: one open set, **Contract staff rollup**, three entries: `Contract Staff` (consolidated, no
  parent), `E10016` and `E10022` added under it. Both still sit under `All Employees`; nothing was
  moved. Open because a short video closes it on camera.
- **PROD**: `Prod New Starter` added by hand under `All Employees`, standing in for PROD's own load.
  No `Contract Staff`.
- **Last deploys to PROD**: B1/B2/B3 complete 27 Nov 02:53 (`7bcaab83`), T2 01:31 (`3379b0ec`), T1
  26 Nov (`19f104e4`); the old Contractor rollup is recorded incomplete.
- **Branches**: `dev`, `release-TM1_Test_PROD`, `live-TM1_Test_PROD`, `attrs-TM1_Test_DEV`,
  `attrs-TM1_Test_PROD`, `restore-TM1_Test_PROD`, and the old `prod-live`, left unused on purpose.

## 5. Open now

**For James**

- Sync DEV: brief 16 E.1 says "no open change set" and the code matches. Confirmed, or does he want
  E.3's clash handling to work with open sets?
- `WFP Headcount` has the same unfed-source shape that broke Benefits, but nothing fails. Fix or
  leave?
- `WFP Workforce Cost` takes 367 seconds to save and 8.5 minutes to rebuild after the rules were
  cleared. Is redesigning the 26 cross-cube feeders worth doing now?
- Attribute values travel only for attributes the change set recorded. Policy, or a confirmed list at
  Build?

**Gaps**

- Re-running failed deletes has no button.
- Several developers on one DEV, each with their own IDE: the overlap warning cannot see another
  IDE's open sets.
- Read-only posture and cloning a DEV are config and TM1 work, with no screen.
- The guide's background E still tells the refresh-first story as history; the long three-copy
  explanation was cut for length and may be worth restoring.

**Half done**

- The video test: lab ready, narration written (`docs/video/DEPLOY_SHORT_NARRATION.md`,
  `DEPLOY_SHORT_VOICE.txt`), not recorded.

## 6. Docs out of step

- **`docs/deploy/TEST_PLAN.md`** — written before the release-from-the-target's-copy change. T2's
  expectation is now true; earlier scenarios still assume the old flow.
- **`docs/deploy/TEST_SCRIPT_CONTRACTOR_ROLLUP.md`** — a follow-along script from before the flow
  changed; needs a pass against the current screens.
- **`CLAUDE.md`** — correct on folder layout, silent on the two-phase flow and on there being no
  first pull.
- **The deployed guide was not current at `f60f98d`.** Five points were fixed there (setup, recovery,
  order, `live-PROD`, the step 9 label), and three more were fixed on 27 Nov but are uncommitted: chores
  per Decision 1, attributes (the `attrs-<server>` branch, recorded values only), and steps 9 and 10
  (feeders reprocessed, DEV's checks run against the target). Treat the working tree as current, not the
  last commit.
- `DEPLOY_LIFECYCLE.md` is current as of `89110fb`.
