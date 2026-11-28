# Deploy screens — the "Contract staff rollup" example, in order

Target `TM1_Test_PROD`. Change set `Contract staff rollup` on `TM1_Test_DEV`, open, with three
entries: `Contract Staff` (consolidated, no parent), and `E10016` and `E10022` added under it.
PROD has `Prod New Starter`, added after its last deploy. Labels are taken from the code.

---

## 1. Change Sets panel — guide step 1

**To get there:** the header control that reads `Change set: <name> · <n> changes` (or `Change sets`
when none is open). For this set it reads `Change set: Contract staff rollup · 1 change`, because
the count is objects, not entries.

**On screen:** panel title `Change Sets`. The open set's row, expanded, lists its entries: the
element add, then `E10016 under Contract Staff` and `E10022 under Contract Staff`, each with the
hierarchy and the change. Buttons on the row: `New`, `Finish & deploy…` (primary, tooltip "Run the
tests, close it, then deploy"), and a `⋯` menu with `Close — run tests` and `Retire — never ship
this`.

**Behind it:** nothing to TM1. The IDE reads the change log (SQLite on the IDE host, mirrored into
the model under `Applications/Governance` for closed sets).

**Stops:** none.

---

## 2. Ready to deploy — before step 2

**To get there:** `Deploy` in the header, then the tab `Ready to deploy`.

**On screen:** heading `Ready to deploy`, then "Change sets on TM1_Test_DEV that can be deployed.
One action, two phases." Two lines: `Pre-deploy — Check PROD · Tests & close · Build release ·
Review` and `Deploy — approve · idle check · Save Data · backup · send · verify`. A `Ready for`
selector with `Select the target…`; choose `TM1_Test_PROD`. The line "Only this change set goes;
nothing else from TM1_Test_DEV. Review stops for element loss and element type changes before
anything is sent." The set's row, with a `Deploy…` button.

**Behind it:** `GET /api/sessions` filtered by target: closed, not retired, not already deployed
there. No server is touched.

**Stops:** the set does not appear if it is open, retired, recorded "nothing to deploy", or already
deployed to that target.

---

## 3. Check PROD — step 2

**To get there:** `Deploy…` on the row. The dialog opens on `Pre-deploy 1 of 4 · Check PROD` (four
steps while the set is open; three when it was already closed). Press `Start pre-deploy`.

**On screen:** first the read-only paragraph: "This check is read-only. It looks at three things:
whether TM1_Test_PROD is busy, whether it has changed since its last deploy, and what it has that
TM1_Test_DEV does not. It builds nothing, runs no tests, and writes nothing to TM1_Test_PROD or
TM1_Test_DEV. It decides whether the deploy can go ahead, and what you should know first."

Then the idle box: `TM1_Test_PROD is idle`, `Chores due in the next 30 min: none`, `Nobody signed
in.` (or the sign-in list with a confirm).

Then the check result box, headed `TM1_Test_PROD changed since the deploy on <date> (<commit>)`,
with "These changes stay on TM1_Test_PROD. Where the release includes the object, it is built from
TM1_Test_PROD's own copy, so the changes travel with it. Where it does not, the deploy leaves the
object alone. Nothing is copied to TM1_Test_DEV." Under it one line: `• Dimension WFP Employee —
1 new element: Prod New Starter`, then `These elements are not in DEV: Prod New Starter.`

Buttons: `Continue` (primary), `Check again`.

**Behind it:** the IDE calls `/api/deploy/pre-check`. TM1 on PROD pushes its model to
`live-TM1_Test_PROD`; the IDE writes PROD's attributes to `attrs-TM1_Test_PROD`; both are compared
with the commit PROD last received. Nothing is written to either model.

**Stops:** a process or chore running ("`<name>` — running (`<state>`). Deploy when it finishes.");
a chore due inside 30 minutes (asks `Deploy anyway` or `Wait`); a rule, process or cube structure
changed on PROD (message names it, and says what to do — carry-back or a change on DEV); a deletion
in this change set that a PROD process still uses; a chore the change set also changed; a chore step
that runs a process the release deletes. Continue stays disabled until the check has run.

---

## 4. Tests & close — step 3

**To get there:** `Continue` on Check PROD.

**On screen:** the explainer ("What runs: the model's tests (assertions) on TM1_Test_DEV — behaviour
tests … and control tests …"), then the paragraph for a block failure, then "If they pass: the change
set is closed and TM1 writes TM1_Test_DEV's objects into the dev branch (the DEV After Close
commit); the IDE writes its attributes to attrs-TM1_Test_DEV. Build Release uses that commit, not
the live DEV files." Button: `Run tests and close`.

After it runs: `Tests: 36/36 passed`, `DEV After Close: <commit>`, and `Continue to Build release`.
Nothing failing, so no "See the N that did not pass" link appears.

**Behind it:** `POST /api/sessions/close`. The tests run on DEV (logic only, 36). The close checks
run read-only (attribute type changes, deleted objects a DEV process uses, attribute values to
accept). The closed record is written into DEV's model; TM1 on DEV pushes to `dev`; the IDE writes
`attrs-TM1_Test_DEV`.

**Stops:** `Cannot close: N block-severity assertions failing. Fix them, or set severity to warn.`,
with the failing tests listed and an `Open tests` button; or `Cannot close: <reason>` from the close
checks. The set stays open.

---

## 5. Build release — step 4

**To get there:** `Continue to Build release`, then `Build release`.

**On screen:** "The release starts from TM1_Test_PROD as it is now and adds this change set. Nothing
else from TM1_Test_DEV is included." After building: `Release <hash> · ships 1`, `replaced ·
dimension WFP Employee`, then `From TM1_Test_PROD` with `WFP Employee: kept Prod New Starter — it
was added on TM1_Test_PROD after the last deploy.` If DEV has differences this release does not
carry, an amber box `On TM1_Test_DEV, but not sent` with tick boxes and `Rebuild with the ticked
ones`. Buttons: `Continue to Review`, and `Rebuild release` once a release exists.

**Behind it:** under the target's deploy lock, the IDE fetches the repo into a temporary clone, takes
PROD's live copy of `WFP Employee` from `live-TM1_Test_PROD`, applies the change set's recorded
element and link changes, writes the tree, and pushes it as one commit to
`release-TM1_Test_PROD`. Nothing is written to either model.

**Stops:** another undeployed change set changed the same object (named, either direction); a
carried file has changes nobody recorded; the target has no recorded starting commit
(`NO_BASE_ERROR`); a subset in the release lists an element the release removes; the dimension's
recorded "before" value no longer matches PROD's copy ("Build release stopped for Employee: …").

---

## 6. Review — step 5

**To get there:** `Continue to Review`.

**On screen:** `Review says in words what will happen on TM1_Test_PROD, and compares the release
with TM1_Test_PROD as it is now.` Then `Deletes: nothing. TM1_Test_PROD keeps everything it has.` and
`Changes: 1 object — dimension`, then one row per shipped object with a **View change** link on the
right. No loss box and no type-change box for this example. Buttons: `Continue to Deploy`, `Back`.

**View change** opens the diff for that object: the target's live file on the left, the release's
file on the right. For a dimension it lists the difference in words first — `element added:
Contract Staff (consolidated)`, `link added: E10016 under Contract Staff, weight 1`,
`link added: E10022 under Contract Staff, weight 1` — with **Show the files** for the raw
side-by-side. `Prod New Starter` is on both sides, so it does not appear. Read-only: the route reads
`live-<target>` and the release commit from Git and writes nothing.

**Behind it:** `prepare` plus the loss comparison read the release commit against PROD's live copy.
Read-only.

**Stops:** a blocking drift on a rule/process/cube; a subset or view the change set owns that PROD
also changed ("… changed on TM1_Test_PROD and is also in this release … choose whose"); an element
loss needing `Yes, remove these`; an element type change needing `Yes, change these`.

---

## 7. Approve — step 6

**To get there:** `Continue to Deploy`.

**On screen:** `Pre-deploy 4 of 4 · Review` gives way to `Deploy · Deploy it`. The line `Ships 1
object · release <hash>.` Then the restore note ("If it goes wrong: restore TM1_Test_PROD's data
folder from the backup this deploy takes …"), the approval tick `I approve sending Contract staff
rollup to TM1_Test_PROD.`, and the backup line: `Save Data, then }IDE.Backup zips TM1_Test_PROD's
data folder beside it. If the archive fails, nothing is sent.` Button: `Deploy to TM1_Test_PROD`.

**Behind it:** the approval is recorded against the exact commit (`POST /api/deploy/git/approve`).
No server is touched.

**Stops:** the button stays disabled until the approval tick is set; an approval for another commit
is refused later (`Refused: the incoming commit moved …`).

---

## 8. Deploy — steps 7 to 10, one screen

**To get there:** `Deploy to TM1_Test_PROD`. The progress line changes as each step runs:
`Checking PROD is still idle…`, `Recording your approval…`, `Saving TM1_Test_PROD's data…`,
`Saving data, then the backup…`, `Verifying…`.

**On screen, when it finishes:** `Done — TM1_Test_PROD is up to date`, then `Checks 5/5 · data saved
<time> · backup }IDE.Backup ran <time> · no drift`, then `Logic checks on TM1_Test_PROD: 6 of 6
passed`, then `Awaiting sign-off. Everything the tool can check has passed; this part is yours. Test
it by hand on TM1_Test_PROD, then confirm it: Change Sets → this change set → ⋯ → “I tested this
on….”.` Buttons: `Done`, `Back`, `Details`.

**Behind it:** the IDE takes the target lock in PROD's own model; checks idle again; runs the drift
check once more; confirms the target has not moved since Build; Save Data on PROD; runs `}IDE.Backup`
(or the site's process); TM1 on PROD pulls `release-TM1_Test_PROD`; the IDE writes the recorded
attribute values, applies subsets and views, runs deletes in dependency order, restores PROD's chore
switches; reprocesses feeders on PROD for every cube whose rules changed; verifies every shipped
object; writes the deploy record into PROD's model and moves the "last received" pointer to the
release commit.

**Stops:** a process running ("Refused: … is already being deployed by …" for the lock, or the idle
refusal); drift found at this point (`TM1_Test_PROD changed after the last deploy: …`); the target
moved since Build (`Refused: TM1_Test_PROD changed after the release was built (…). Run Build
Release again and approve the new release.`); Save Data failed; the backup failed (`Refused: the
backup process "}IDE.Backup" failed on TM1_Test_PROD (…). Nothing was sent. Set a backup process on
the target, or fix }IDE.Backup.`); the pull failed (TM1 rolls it back); a delete the target refuses
(reported as incomplete, not a clean success).

---

## 9. Sign-off — part of step 10

**To get there:** `Done`, then the header's `Change Sets`, the set's row, `⋯`.

**On screen:** `I tested this on TM1_Test_PROD` (disabled while it runs: `Signing off…`). After it,
the row shows `Tested on TM1_Test_PROD by <name> · <date> <time>`.

**Behind it:** `POST /api/deploy/git/signoff`, recorded on the deploy record and mirrored into the
model. Nothing on PROD changes.

**Stops:** none; it is a record of a person's test.

---

## 10. Deploy report — the record from step 10

**To get there:** `Details` on the result screen, or `Deploy → History` and the deploy's report.

**On screen:** `Deploy report`. `The target is at <commit>`. Sections including `After the deploy`,
`To send to users`, `Views and subsets that did not apply`, `Not confirmed on the target`, and
`No object list was recorded for this deployment.` when there is none.

**Behind it:** `core/deploy-records.js` reading the deploy record from `Applications/Governance` in
PROD's model.

**Stops:** none.

---

## What would stop this example, and where

- Before Review: PROD busy, a chore due, a rule/process/cube edited on PROD, or the deletion check.
- At Build: another change set on the same object, or a recorded "before" that no longer matches.
- At Review: any element loss or type change (needs an explicit yes, not a stop).
- At Deploy: drift appearing between Review and the pull, the target moving since Build, Save Data,
  the backup, or a refused delete.

No other screen in the flow for this example.
