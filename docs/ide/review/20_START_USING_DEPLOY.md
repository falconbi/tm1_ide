# 20 — "Start using deploy": a guided setup from Simple mode

**Date:** 29 Nov 2026 · **Status:** planned, not started · **For:** OpenCode, when James says go

## The problem

A team can use the IDE with the deploy process switched off (Server Admin → IDE → Simple mode) for
months. When they then switch deploy on, nothing guides them:

- GitHub setup is there, but they have to find it and know the order.
- DEV and PROD now differ by months of work, and none of it is in a change set.
- Saves made with no change set open are listed in Change Sets ("not in any change set"), which
  tempts someone to adopt months of old work into a release.

Most teams will get this wrong without help.

## The decision (James, 29 Nov)

**Start from a clean DEV, cloned from PROD.** No comparing DEV with PROD, and no object-by-object
decisions. Anything DEV has that PROD needs goes to PROD the way the team does it today, *before*
the switch. Then DEV is re-cloned from PROD, so both start identical.

Old work is **retired and marked, never deleted**. History stays for audit, and nothing old can be
deployed or adopted.

## The guide

It opens when someone switches Simple mode off (and from Admin, as a fifth situation: "Starting to
use deploy"). It uses the same layout as the new Admin screens: numbered steps down the page, each
unlocking when the one before is done (`client/src/components/DeployAdmin.jsx`, `Step`/`Tick`).

1. **Finish what's on DEV first.** Says plainly: "Anything on DEV that PROD needs, move to PROD now,
   the way you do today. The next step replaces DEV with a copy of PROD." Tick to confirm.
2. **Clone DEV from PROD**, outside the IDE. Tick when done. Keep DEV's `}git.ctx` if DEV was
   already linked (the same note as "About to restore or re-clone DEV").
3. **Name the servers.** Which is DEV, which is PROD, and TEST if there is one. Never preselect a
   server whose name contains PROD as TEST (see the fix in `DeployAdmin.jsx` `RecloneTest`).
4. **Readiness check on each.** The existing scan (Model health → Git readiness / GitHub setup →
   Check readiness), with the fix for each finding. The step blocks until it's clean.
5. **Link each server to the repository.** GitHub setup's link, done inline, server by server. Each
   server writes its own objects (TM1 Git) and attributes (the IDE, `attrs-<server>`) as its starting
   point.
6. **Clear the old work** (section below). Shows exactly what will be retired, then one confirm.
7. **Switch deploy on.** Simple mode goes off last. Final line: "From here, every change goes in a
   change set."

If the guide is left part-way, it reopens at the first unfinished step.

## Clearing the old work (step 6)

Done once, after the re-clone, in one confirmed action. Nothing is deleted.

| What | What happens | Why |
|---|---|---|
| Saves in no change set (`log_entries.session_id IS NULL`, this server) | Marked replaced: new column `replaced_at` + `replaced_reason` ("DEV re-cloned from PROD on <date>"). `getUnownedEntries` and `adoptEntries` skip them. | DEV was replaced; those saves no longer describe it. The "not in any change set" banner must not offer them. |
| Open change sets on DEV | Retired, with the reason. | Their work went with the old DEV. |
| Closed change sets never deployed | Retired, with the reason. | They were recorded against the old DEV; a release built from them would be wrong. |

All of them stay visible under **Done** in Change Sets, as retired with the reason. Use the existing
retire path (`/api/sessions/:id/retire`, `markSessionWontDeploy`) for the change sets. Write the
"replaced" mark in `core/change-log.js` next to `getUnownedEntries` / `adoptEntries`.

## Also needed

- **"About to restore or re-clone DEV"** in Admin should offer the same "clear the old work" step,
  because a re-clone at any time makes old unowned saves meaningless.
- **Docs:** a short section in `docs/deploy/DEPLOY_LIFECYCLE.md`, "Starting from Simple mode", and a
  line in the guide article if the community version covers Simple mode.

## Tests

- Marking replaced: unowned saves before the mark aren't listed or adoptable. Saves after it are.
- Retire on clear: open and closed-undeployed sets are retired with the reason. Deployed sets are
  untouched.
- The guide can't switch Simple mode off before every server is linked and the clear step is done.
- No PROD-named server is preselected as TEST.

## Done means

A team coming from Simple mode is walked from "deploy off" to "deploy on" with DEV and PROD
identical, both linked, nothing old adoptable or deployable, and the history intact.
