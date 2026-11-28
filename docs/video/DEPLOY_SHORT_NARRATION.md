# Deploy — narration, screen by screen

Example: change set **Contract staff rollup 2** on `TM1_Test_DEV` (open, three records: the
`Contract Staff` consolidation, and `E10016` and `E10022` under it), target `TM1_Test_PROD`, which
has **Prod New Starter** added by its own load since the last deploy.

About **24 minutes** at a normal pace. **Bracketed lines are screen actions — do not read them.**
"On screen" is what should be visible.

---

## 1. What Deploy is

**[IDE open on `TM1_Test_DEV`, Deploy tab in view.]**

> This is the TM1_IDE Deploy process, and it does one thing: it takes a single piece of finished work
> from development and puts it on a live TM1 server.
>
> Not everything on DEV.
>
> A change set is central to how deploy works. A developer opens a change set and all changes are
> captured within it. Only one change set can be open at one time. The developer can close it and open
> another to split work, but each is personal, not shared.
>
> The change set gets tested and released in the process, and once it is ready it is approved and
> deployed within a governed process that is all logged.
>
> In this example I go straight from DEV to PROD to keep it short. In practice you would send the same
> change set to TEST first, try it with real-shaped data, then send it to PROD: two targets, two
> releases, two approvals, one change set. A change set, once closed, can be deployed multiple times,
> and the process will test and create the release for each target server — all logged and approved
> for each.
>
> After each PROD deploy, TEST is cloned from PROD again. This keeps TEST aligned and removes a
> serious drift risk between PROD and TEST.
>
> Let's review the administration and setup first.

## 2. Where the menu is

> Change Sets are shown above the main panel, and within this we see the Deploy menu. This holds all
> the settings.
>
> It is a list down the left: Ready to deploy, History, Lenses, Drift, Model health, Sync DEV, GitHub
> setup, Admin. I will take them in that order, because each one answers a different question, and
> then we deploy.

## 3. The menu, one item at a time

### Ready to deploy

**[Click `Ready to deploy`.]**

> "Ready to deploy" is the queue: change sets on this server that can go somewhere.
>
> Two panels. The top shows all change sets not yet closed. Below it, all the change sets that were
> closed and are ready to deploy; closing them aligned them with a target, and you can filter by that,
> because a set already on TEST is still waiting for PROD.
>
> Filter by TEST, then deploy to PROD. That is the usual order, and the filter is how you see what is
> left at each stage.
>
> A closed row shows the tests it passed and a short code. That code is the DEV After Close commit:
> when a change set closes, DEV writes its whole model into Git as one commit, and that commit is what
> a release is built from.

### History

**[Click `History`, pick `TM1_Test_PROD` in the selector.]**

> "History" is every deploy that ran: when, by whom, from where to where, what was approved, and the
> report. Nothing is edited there. It is the record.
>
> Select the server you deployed into and the deployed change sets are listed. The top block is the
> latest deploy on that server: the commit, the date, the summary, and a "Report" link. Below it,
> every approval: the commit, who approved it and when, their note, what they added themselves, and
> what came in as a dependency.
>
> Click the report and you get the detail: who approved, what shipped, the commits, the checks, the
> drift, every element that was removed, and the backup. That report is also written into the target's
> own model, under Applications/Governance, so any copy of the IDE pointed at that server sees the
> same history.
>
> Further down are the earlier REST pipeline archives — packages from before this flow, with their own
> columns and the objects in each. They stay for audit; nothing new is written there.
>
> This is the governance part. A year later, "who changed the Employee dimension, and when?" is
> answered here, with the approval and the backup that go with it.

### Lenses

**[Click `Lenses`.]**

> "Lenses" ships the small web screens built on this model. They have their own governed deploy. The
> process is not managed through Git and is done separately; it is simple, and it is documented in the
> repository documents.

### Drift

**[Click `Drift`, choose the target.]**

> "Drift" compares the target as it is now with the commit it last received. It is read-only.
>
> Behind the button, the target writes its own copy into Git as `live-<target>`, the IDE refreshes the
> target's attributes into `attrs-<target>`, and both are compared with the deploy note. Same is
> clean; different is drift, and every difference is listed with the object and what changed — an
> element added by a load, a rule edited by hand, a subset changed, a chore's schedule moved.
>
> The split matters. A rule, a process or a cube structure is code: a change there stops the next
> deploy, because code has to go through DEV. Data — elements, subsets, views, chores — is carried:
> the release starts from the target's own copy, so the change survives the deploy instead of being
> overwritten.
>
> Why run it by hand when a deploy checks anyway? Three reasons. Before a deploy, to know whether it
> is going to stop before you start one. Weekly, to see what the target has done on its own before
> deciding whether to sync it to DEV. And before building a release, to know what it will have to
> carry.
>
> The recovery is not here; it lives in Admin. I will come to it at the end of the menu.

### Model health

**[Click `Model health`, then `Run health check`.]**

> "Model health" runs the model's own checks and its readiness scan, at any time and outside a
> deploy. A developer uses it while working, to see whether a change broke a number before bothering
> anyone. An admin uses it to answer "is this model sound?" without starting a deploy.
>
> One button, and four answers.
>
> "Assertions" are the model's own checks, with the counts and every failure listed: what it expected,
> what it got, and what to do about it. All, Logic and Quality filter the list. Checks live in the
> model that owns them, so on DEV you see DEV's checks, and on a target you see that target's copy —
> which is how a deploy can run the same checks against the server afterwards.
>
> "Git readiness" is the round-trip scan: views, subsets and member names that would not survive
> being written into Git and read back, with the fix for each. It is the same scan as "Check
> readiness" on GitHub setup.
>
> "House standards" is the small stuff that makes a model usable when someone opens it: cubes with no
> Default view, dimensions with no Default subset.
>
> Two scopes inside Assertions. Logic checks prove the model computes — a total against its children,
> a balance that ties, an exact number. Quality checks read the data against a threshold, for the data
> owner. On DEV, quality is not run and the screen says so, because DEV's data is a copy that gets
> rebuilt; quality is only meaningful on TEST or PROD, where the data is real. That is also why only
> a failing logic check turns this screen red — a quality failure is an amber data warning.
>
> **[Click `Manage assertions`.]**
>
> A check is a description, the MDX query that produces the number, the value expected, and a
> tolerance. Then Severity: block stops a close, warn only records. Then Scope: logic or quality.
> Then tags, and a Fixture switch with a Setup process, for checks that need a known input — that
> process writes a known position and employee into the reserved Test version, so the check asks for
> one answer. The fixture is recorded with the test, which is why a red result always says whether the
> model changed or the data did.

### Sync DEV

**[Click `Sync DEV`.]**

> "Sync DEV" copies PROD's own changes back onto DEV, separately from a deploy, and it is the only
> place where a target writes back onto DEV.
>
> It is for the times when PROD's own changes matter to your work: a load added forty accounts
> overnight and you are about to map them. It reads PROD, works out what DEV does not have or has
> differently, and lists it. Everything is ticked; you untick anything you want to skip this time. An
> untick is not a merge and not a keep-forever — it comes back at the next sync.
>
> Where both sides changed the same thing, PROD's value wins by default, and the clash is listed with
> both values and the change set that made the DEV change. The developer who made it is told, with
> their change set named.
>
> Two rules. It refuses while any change set is open on DEV, because it writes into DEV and would move
> the data under work in progress; close or retire first. And a chore copied across is switched off on
> DEV as it lands, so a sync cannot start something running.
>
> The work is recorded in a change set of kind `sync`, which owns nothing and can never be deployed.
> Typically it is run weekly, or whenever DEV is falling behind — not on the path to PROD.
>
> The screen carries all of this itself. Open "Full steps — how this works" and it says what it reads,
> in what order, what it leaves alone, what happens to a clash, chores and attributes, and that a
> failed write stops the run and names what was and was not written.

### GitHub setup

**[Click `GitHub setup`, open `Full steps — how this works`.]**

> "GitHub" setup is how a server is linked to its repository.
>
> A server is linked once, and that link is what every other screen reads: which repository, which
> branches, and which role this server plays. So this is the foundation, not a setting.
>
> What you need before you start: an empty repository, and a token with read and write access. The
> token cannot create the repo, so it has to exist first.
>
> Then, in order: what this server is; a readiness check, which looks for views and subsets that would
> not round-trip through Git and blocks the link if it finds one; and "Link to repo (GitInit)" with
> the repository address and the label.
>
> The other buttons each do one thing. "Check readiness" runs the same scan without linking. "Commit
> current state (no change set)" writes the server's model into Git outside a change set — for first
> setup, not for work. "Link to a different repo" moves a server to another repository, and it is
> refused while a recorded deploy would be stranded. And when a linked server has no attributes
> branch, an amber card offers "Write attributes".
>
> Linked servers skip the form, as DEV and PROD do here: the screen just shows the link. The panel
> stays either way, so every box can be looked up where it is rather than remembered.
>
> **[Switch to the repository's branch list.]**
>
> This is where the branches make sense, so here they are.
>
> "dev" is DEV's model, written every time a change set closes. That is the commit a release is built
> on.
>
> "release-PROD" is the one commit PROD will pull: PROD's own copy, plus one change set. It is rebuilt
> each time you build a release.
>
> "live-PROD" is PROD's snapshot, written by PROD itself at every check. It is how drift is measured.
>
> "attrs-PROD" holds attributes, which TM1's Git export leaves out, so the IDE keeps them separately.
>
> Four branches, one job each. Nothing else from DEV is in the release.

### Admin

**[Click `Admin`.]**

> "Admin", last, holds the resets and the record of a restore. It is where you go when something has
> to be started again, not part of the path a change takes.
>
> "TEST was re-cloned from PROD." After you rebuild TEST outside the IDE, press this. TEST writes its
> own objects into Git and the IDE records that as TEST's starting point, writes its attributes, and
> starts a new test cycle. Any TEST deploy that never reached another server is superseded and has to
> be deployed to TEST again — it shows you which ones first.
>
> "Start again with a new repository." This clears this IDE's deploy note for a server, so it can be
> linked to a different repository. It refuses while a closed change set is still waiting to deploy:
> starting again would strand its work. The old repository stays as the archive.
>
> "A deploy went wrong and the target was restored." After the data folder is restored on the server,
> this records which backup it came from: the backup name, copied from the deploy report, and the
> target name typed to confirm. It moves the release branch, the deploy note and the attributes back
> to that backup's tag, marks the deploy reverted, and returns the change set to waiting for the
> target.
>
> "Prepare DEV for restore." If DEV is being rebuilt from a backup, this checks that no change set is
> open first, because an open set would be lost with the restore.

## 4. Ready to deploy, for this example

**[Deploy → `Ready to deploy`.]**

> Two rows matter here.
>
> "Contract staff rollup 2" is in progress. It is open, so it still needs the tests and the close
> before it can be released. That is the one I will walk through.
>
> "Employee Consol 2" is closed. It shows 38 of 61 tests and a short code. That code is the DEV After
> Close commit — the commit the release will be built from.

## 5. Opening it, and what pre-deploy promises

**[Choose `TM1_Test_PROD` in `Ready for`. Click `Deploy…` on Contract staff rollup 2.]**

> Choose the target first. Only servers that are not this one appear.
>
> The dialog opens on the first pre-deploy step. The line under the step numbers says what the whole
> pre-deploy is for: it checks the target, runs the tests, builds a release of just this change set,
> and shows you the plan. Nothing on PROD changes during these four steps.
>
> After pre-deploy, Deploy is the part that updates PROD, and it carries the approval and the backup.
> So: look first, then send.
>
> **[Click `Start pre-deploy`.]**

## 6. Pre-deploy 1 of 4 — Check PROD

> The first step is read-only, and says so: it looks at whether PROD is busy, whether anyone changed
> PROD since its last deploy, and what PROD has that DEV does not. It builds nothing, runs no tests,
> and writes nothing to either server.
>
> Two things happen behind it. TM1 on PROD writes its own model to "live-PROD". The IDE writes PROD's
> attributes to "attrs-PROD". Both are compared with the commit PROD last received.
>
> First the idle box: nothing running, no chore due in the next 30 minutes, nobody signed in.
>
> Then the findings. "TM1_Test_PROD changed since the deploy on <date> (<commit>)": one new element,
> Prod New Starter. That is PROD's own load, not mine. It is kept: this deploy will not remove it,
> because where the release includes an object it starts from PROD's own copy.
>
> We review this now, before building, because it decides whether the deploy can go ahead at all. A
> rule, a process or a cube structure changed on PROD stops the deploy: that is code, and code has to
> go through DEV. A change like this one, data, is carried.
>
> **[Click `Continue`.]**

## 7. Pre-deploy 2 of 4 — Tests and close

> This runs the model's own tests on DEV: 36 logic checks. Behaviour checks prove the numbers still
> produce the approved result; control checks prove the model holds together on any data.
>
> They run here, not on PROD, because PROD's data is different. A failing check with severity block
> stops the close and leaves the change set open, with the failing tests named. A warn failure is
> recorded and does not stop anything. That is the point: a deploy should only carry work that has
> proved itself, and the result of the tests is what the close records.
>
> **[Click `Run tests and close`.]**
>
> The result box shows "Tests: 36 of 36 passed", then "The change set is closed", with the DEV After
> Close commit. From here the set cannot be edited, so what was tested is exactly what will be
> deployed.
>
> **[Click `Continue to Build release`.]**

## 8. Pre-deploy 3 of 4 — Build release

> Build release makes the one thing that will be sent to PROD: one commit, on "release-PROD".
>
> It starts from PROD's own copy of the objects this change set touches, so the new starter is already
> in the Employee dimension it builds. Then it applies only my recorded changes: add Contract Staff,
> place the two people under it. For rules, processes and cube structure it takes DEV's files instead,
> because those are code. Nothing else from DEV is included.
>
> **[Click `Build release`.]**
>
> The result is the release: "ships 1", "replaced · dimension WFP Employee", and a "From
> TM1_Test_PROD" panel. That panel is the release's own account of what it took from PROD: "kept Prod
> New Starter — it was added on TM1_Test_PROD after the last deploy". It is there so you can see the
> target's work travelling with the release instead of being quietly overwritten.
>
> The amber box, if it appears, is the other half of the same idea: objects that differ on DEV and are
> not in this release. That happens all the time. Someone changed a view on DEV outside a change set,
> or a tool edited something without recording it. They are listed by name, with a tick box each.
> Leave them and they stay as they are on PROD. Tick one and rebuild, and it goes into this release
> too. It is a deliberate choice: it is not part of the change set's work, so the release will not
> carry it silently.
>
> The change set is already closed at this point; build only reads it.

## 9. Pre-deploy 4 of 4 — Review

> Review is the last look, and the release exists: nothing has been sent.
>
> It compares the release with PROD as it is at this moment. Here it reads "Deletes: nothing. PROD
> keeps everything it has." and "Changes: 1 object — dimension". Below that, the plan, object by
> object.
>
> Two things would stop you here and ask for an explicit yes: elements the release would remove, and
> elements whose type changes, because TM1 clears the values stored against a leaf that becomes a
> consolidation.
>
> **[Click `View change` on `dimension WFP Employee`.]**
>
> Every object in the release has a diff. This one shows exactly what the pull will change on PROD:
> the target's file on the left, the release's on the right. A dimension is read in words first:
> element added, Contract Staff, consolidated; two links added, the two people under it. Nothing
> removed. Prod New Starter is on both sides, so it does not appear — which is the point: the target's
> own work travels with the release rather than being replaced by it. "Show the files" gives the raw
> side-by-side for anyone who wants it.
>
> **[Close the diff.]**
>
> That completes pre-deploy: the set was closed and tested, the release was built from PROD's copy
> plus this change set, and this screen is the plan. You can stop here. Nothing has been touched, and
> you can come back later and deploy the same release, to one target or to TEST and then PROD.
>
> **[Click `Continue to Deploy`.]**

## 10. Deploy — approval

> Deploy is one screen and it carries the human decision.
>
> "Ships 1 object · release <hash>". The tick box says "I approve sending Contract staff rollup 2 to
> TM1_Test_PROD". That approval is recorded against that exact commit. If the release were rebuilt,
> the approval would not carry over: you would approve the new one.
>
> The backup line says what will happen before anything is sent: "Save Data, then }IDE.Backup zips
> TM1_Test_PROD's data folder beside it. If the archive fails, nothing is sent." The backup is taken
> before the pull, and its name tags the release commit, so a recovery can point Git back at exactly
> the state PROD was in.
>
> **[Tick the approval. Click `Deploy to TM1_Test_PROD`.]**
>
> In order: check PROD is still idle; take the deploy lock so no second deploy can run; check drift
> once more; Save Data; run the backup; TM1 Git pulls the release, all or nothing; the IDE writes the
> attribute values the change set recorded, applies subsets and views, runs the deletes in dependency
> order, and puts PROD's chore switches back; then it reprocesses the feeders of every cube whose
> rules changed; then it verifies every object landed.

## 11. The result, the report and sign-off

> "Done — TM1_Test_PROD is up to date", with the checks, the time data was saved, the backup that
> ran, and the drift check. Then "Logic checks on TM1_Test_PROD: 6 of 6 passed": the checks that need
> no test data are run on the target itself.
>
> It is not finished, though. It says "Awaiting sign-off": everything the tool can check has passed,
> and the rest is a person using it. The sign-off is in Change Sets, on the set's row: "I tested this
> on TM1_Test_PROD". That records who tested it and when.
>
> **[Click `Details`.]**
>
> This is the deploy report: who approved it, what shipped, the commits, the checks, the drift, and
> every element that was removed. It is kept in PROD's own model, under Applications/Governance, so
> any copy of the IDE pointed at PROD sees the same history. That is what an auditor needs: the change
> set, the approval, the backup, and the result, in one place.

## 12. When it goes wrong

> Deploys can fail, and the design says what happens in each case.
>
> The TM1 Git pull fails. That is the first write, and TM1 gives you all or nothing: a failed pull is
> rolled back, so PROD is left as it was. The IDE's own writes — attribute values, subsets, views —
> run after the pull, so if the pull fails they do not run either. You get a failed deploy, not a
> half-deployed model.
>
> The deploy succeeds but something is wrong. Two paths. If the problem is small and understood, fix
> it directly on PROD and record what you did. If not, restore PROD from the backup this deploy took:
> the admin restores the data folder, then tells the IDE which backup, and it moves the release
> branch, the deploy note and the attributes back to that backup's tag, marks the deploy reverted, and
> the change set returns to waiting for PROD.
>
> Someone edited a rule or a process on PROD. That is drift, and the next check stops on it, because
> code must go through DEV. The fix is to carry PROD's version back onto DEV, close that as its own
> change set, and release it; then re-clone TEST from PROD before the next cycle, so all three servers
> agree again.

---

## What the lab has, right now

| | |
|---|---|
| Change set | **Contract staff rollup 2**, open on `TM1_Test_DEV` |
| Record 1 | `ELEMENT_ADDED` — `Contract Staff`, Consolidated, no parent, hierarchy WFP Employee |
| Record 2 | `ELEMENT_LINKED` — `E10016` under `Contract Staff`, weight 1 |
| Record 3 | `ELEMENT_LINKED` — `E10022` under `Contract Staff`, weight 1 |
| DEV | `E10016` and `E10022` sit under both `All Employees` and `Contract Staff` |
| PROD | `Prod New Starter` only; no `Contract Staff` |
| Expected | `ships 1`, `replaced · dimension WFP Employee`, `Deletes: nothing`, `Tests: 36 of 36 passed` |
