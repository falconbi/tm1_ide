# Deploy a change set — short walkthrough

About **3 minutes**. The simple path: one change set, DEV to PROD, while PROD has changed by itself.
Everything else (TEST cycle, sync, carry-back, recovery) lives in the written guide.

## Before recording

| Setting | Value |
|---|---|
| IDE | `http://localhost:8083` |
| Source server | `TM1_Test_DEV` |
| Target server | `TM1_Test_PROD` |
| DEV | Open change set **Contractor rollup**: a new top-level consolidation **Contractors** in WFP Employee with 2 employees under it (they also stay in their current parent) — set up by OpenCode, see the prompt at the end |
| PROD | One employee added on PROD only: **Prod New Starter** (stands in for PROD's own daily load) |
| Idle | No process or chore running on either server |
| Browser | Dark theme, 100–110% zoom, notifications off |
| Keep off camera | `.env`, `config/servers.json`, tokens |

**[Bracketed] lines are screen actions — do not read them.** Check each button label against the
screen while recording; the wording below follows the current build.

---

## 0:00 — The problem this solves

**[IDE open on `TM1_Test_DEV`, WFP Employee open in the Dimension Editor, Contractors expanded.]**

> On DEV I've added a Contractors rollup to the Employee dimension.
>
> Meanwhile PROD has been loading new starters by itself — it now has an employee DEV has never seen.
>
> A TM1 Git deploy replaces the whole dimension. Done the naive way, my change would wipe out PROD's new starter. This deploy keeps both.

## 0:25 — The change set

**[Open Change Sets. Open Contractor rollup. Show the recorded entries.]**

> Everything I did is recorded in this change set: the new consolidation, and the two employees placed under it — each with its before and after.
>
> That record is what gets deployed. Not "whatever is on DEV".

**[⋯ menu → Close. Show the tests passing and the set closing.]**

> Closing runs the model's tests, and TM1 Git writes DEV into Git. From here the change set can't be edited — it's the thing that gets tested and deployed.

## 0:55 — Check PROD

**[Deploy → Ready to deploy. Choose Contractor rollup and `TM1_Test_PROD`. Start. Step: Check PROD.]**

> First, the IDE checks PROD is quiet — nothing running, no load about to start.
>
> Then TM1 Git on PROD writes PROD's current objects into Git, and Git compares them with what PROD was last given.
>
> It finds one thing: the Employee dimension changed on PROD. That's the new starter. It's marked "kept in the release" — not a problem.

## 1:25 — Build release

**[Step: Build release. Click Build.]**

> Build release starts from PROD's own copy of the Employee dimension — so the new starter is already in it.
>
> Then it applies only my recorded changes: add Contractors, place two employees under it.
>
> Nothing else from DEV comes along — not other people's work, not anything DEV happens to be missing.

## 1:55 — Review

**[Step: Review. Show the lines.]**

> Review says in plain words what PROD will get.
>
> Changes: the Employee dimension. One element PROD added itself, kept. Deletes: nothing. PROD keeps everything it has.
>
> If anything were going to be removed, it would stop here and name it.

## 2:15 — Approve and deploy

**[Approve. Then Deploy. Let the steps run.]**

> I approve this exact release. Then the deploy runs in order:
>
> Save PROD's data, take a backup and tag it in Git, then TM1 Git on PROD pulls the release. The IDE writes what Git can't — attribute values, views and subsets — and checks everything landed.

## 2:40 — Check PROD

**[Switch to `TM1_Test_PROD`. Open WFP Employee. Show Contractors with its 2 employees, and Prod New Starter.]**

> On PROD: the Contractors rollup is there — and the new starter PROD loaded by itself is still there.
>
> My change went in. PROD's own work stayed.

**[Open the deploy report. Click "I tested this on TM1_Test_PROD".]**

> Last, I sign it off. The report keeps who approved it, the backup it can be restored from, and who checked it.

## 2:55 — Close

> One change set. A release built from PROD's own copy plus my recorded change. Nothing PROD did is undone.
>
> The written guide explains every step, and the code is in the repo if you want to build your own.

---

## Related written guide

- How a TM1 deploy works — https://falconbi.github.io/articles/how-tm1-deploys-work/
