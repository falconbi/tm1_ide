// ── In-app contextual help content ──────────────────────────────────────────
//
// One entry per editor/area, shown via HelpPanel.jsx from a '?' toolbar button.
// This is the pilot for replacing docs/index.html (a standalone GitHub Pages
// doc that had drifted — wrong keyboard shortcuts, a removed snippet still
// mentioned): content that ships with the code gets reviewed alongside the
// change that would make it stale, instead of living on a separate page
// nobody remembers to update.
//
// Each entry's `sections` is a list of { heading, body } — body is plain
// strings/JSX-free markdown-lite (rendered by HelpPanel with basic `code`
// span support only), kept deliberately simple rather than pulling in a
// markdown renderer for a handful of paragraphs.

export const HELP_CONTENT = {
  rules: {
    title: 'Rules Editor',
    sections: [
      {
        heading: 'Formatting',
        body: 'Click **Format** in the toolbar to format the entire rules file. To format a single rule, select it first — the formatter applies only to the selection. Formatting preserves regions, comments, and feeders structure.',
      },
      {
        heading: 'Validation',
        body: '**Check** runs the current buffer through the static validator and the live TM1 `CheckRules` endpoint, showing errors inline with a pass/fail glow on the button.',
      },
      {
        heading: 'Cell Trace',
        body: 'The **Trace** panel lets you enter element coordinates and see the full calculation chain — which rules fired, in what order, and what intermediate values were produced.',
      },
      {
        heading: 'Regions',
        body: 'Use `#Region Name` / `#EndRegion` to fold and organise sections. The **Regions** menu jumps to any region; **Collapse/Expand** toggles all of them at once.',
      },
      {
        heading: 'Functions & autocomplete',
        body: 'The **Ref** panel (toolbar) is a lookup reference of every TM1 function, grouped by family (Cell, Cube, Dimension, Element, Attribute, Subset, View, Process, Security, Text & Date, Math, ...) with each function\'s signature and description. Structural templates (loops, IF/ELSE, datasource setup) are ready to insert. As you type, **autocomplete** offers any function — select one to insert it; statements complete as `NAME;`. Select a block and press `Ctrl+/` to comment or uncomment it.',
      },
      {
        heading: 'Feeders',
        body: '**Fire Feeders** runs `CheckFeedersForRules` for this cube, recalculating feeder propagation. Open a view afterward to see zero-value rule cells highlighted amber.',
      },
    ],
  },

  ti: {
    title: 'TI Process Editor',
    sections: [
      {
        heading: 'Sections',
        body: 'The editor splits into four tabs: **Prolog**, **Metadata**, **Data**, **Epilog** — matching TM1\'s own process structure. A dot on a tab means it has unsaved edits.',
      },
      {
        heading: 'Parameters & variable naming',
        body: 'The **Parameters** panel defines input parameters. All IDE-generated code follows the prefix convention: `p` parameter, `v` string variable, `n` numeric variable, `s` server name, `c` cube name.',
      },
      {
        heading: 'Running',
        body: 'Click **Run** to execute via `tm1.ExecuteWithReturn`, which returns timing and the error log filename inline. Results and any errors appear in the panel below.',
      },
      {
        heading: 'Debug capture',
        body: 'Click the gutter next to a line to add a capture point, then run and capture. The process runs to completion; the IDE records the selected watches each time execution reaches a capture point.',
      },
      {
        heading: 'Datasource',
        body: 'The **Datasource** tab configures the TI data source — type (None, ASCII, ODBC, TM1CubeView, TM1DimensionSubset), file path, delimiter, and header row settings.',
      },
      {
        heading: 'Validation',
        body: '**Check** runs the static validator (section structure, IF/WHILE/FOR block matching, argument counts) against the current buffer.',
      },
      {
        heading: 'Functions & autocomplete',
        body: 'The **Ref** panel (toolbar) is a lookup reference of every TM1 function grouped by family, plus ready-to-insert structural templates (loops, IF/ELSE, datasource setup). As you type, autocomplete offers any function or keyword — statements complete as `NAME;`. Select a block and press `Ctrl+/` to comment or uncomment it.',
      },
    ],
  },

  dimension: {
    title: 'Dimension Editor',
    sections: [
      {
        heading: 'Views',
        body: 'Switch between **Tree** (hierarchy), **Flat** (list), **Grid** (structural edit), and **Attrs** (attribute grid) using the view toggle.',
      },
      {
        heading: 'Elements & edges',
        body: 'Select an element in the tree for **+ Child** and **Del**. Drag an element onto a consolidation to add it there; edit the weight in the element panel.',
      },
      {
        heading: 'Bulk import',
        body: '**Bulk** opens a paste box for a tab-separated element list. The **Attrs** view also accepts pasted or CSV-uploaded attribute values (Element, Attr1, Attr2…).',
      },
      {
        heading: 'Filtering',
        body: 'Filter the element list by an existing subset or free-text search — both apply to Tree, Flat, and Grid views at once.',
      },
      {
        heading: 'Picklists',
        body: 'The **Picklists** button manages string-attribute picklists (constrained value lists) for this dimension.',
      },
      {
        heading: 'Used in',
        body: 'The "Used in N cubes" row expands to show every cube and TI process that references this dimension.',
      },
    ],
  },

  view: {
    title: 'View Editor',
    sections: [
      {
        heading: 'Native views',
        body: 'Drag dimensions between the Row, Column, and Title (filter) axes. Click a dimension pill to assign a subset — a named subset or an inline member selection.',
      },
      {
        heading: 'MDX views',
        body: 'Switch to MDX mode to write a raw MDX query. The result grid renders the same way as a native view, and MDX views save back to the server.',
      },
      {
        heading: 'Writeback',
        body: 'Click a numeric cell to edit it inline — writes go through `tm1.Update`, and the cell flashes green on success. Right-click a cell for trace, transaction log, annotations, and copy-intersection.',
      },
      {
        heading: 'Saving',
        body: 'The **Save** split button offers Save, Save As (new name), and — for MDX views — Save as Native, plus Save as Default View for this cube.',
      },
      {
        heading: 'Auto-refresh',
        body: 'A view auto re-executes when the rules for its cube are saved elsewhere in the IDE, so the grid never shows stale calculated values.',
      },
    ],
  },

  subset: {
    title: 'Subset Editor',
    sections: [
      {
        heading: 'Visual mode',
        body: 'Browse the hierarchy tree and tick members to build a static subset. Converting to MDX from here is one click if you need an expression instead.',
      },
      {
        heading: 'MDX mode',
        body: 'Write an MDX set expression directly. **Preview** executes it against the live server and shows the resulting member list before you save.',
      },
      {
        heading: 'Usage',
        body: '**Scan for usage** lists every cube view and TI process that references this subset, so you can check impact before changing it.',
      },
    ],
  },

  chore: {
    title: 'Chore Editor',
    sections: [
      {
        heading: 'Schedule',
        body: 'Set the start date/time and the recurrence frequency (days, hours, minutes, seconds). Execution mode controls whether steps commit as one transaction or independently.',
      },
      {
        heading: 'Steps',
        body: 'Add TI processes as steps, reorder them, and set per-step parameter values. Steps run top to bottom.',
      },
      {
        heading: 'Active / Inactive',
        body: 'Toggle **Active** to enable or disable the schedule without deleting or reconfiguring the chore.',
      },
    ],
  },

  sql: {
    title: 'SQL Editor',
    sections: [
      {
        heading: 'Connections',
        body: 'Connects to external databases — MSSQL, PostgreSQL, MySQL, SQLite. Manage connections with the **+** button next to the connection dropdown.',
      },
      {
        heading: 'Schema browser',
        body: 'The left panel lists tables and columns for the active connection. Click a table or column to insert its name at the cursor.',
      },
      {
        heading: 'Saved queries',
        body: 'Save a query for reuse per connection, and reload it later from the saved-queries list.',
      },
      {
        heading: 'Post to TI',
        body: 'Copies the current query as a ready-to-paste TI datasource configuration snippet, for pulling this query into a process.',
      },
    ],
  },

  changesets: {
    title: 'Change Sets',
    sections: [
      {
        heading: 'One place',
        body: '**Change sets** in the header is the single entry point. It shows the open set, the closed ones waiting for a target, and the deployed ones; **New** starts another.',
      },
      {
        heading: 'Personal, one at a time',
        body: 'A set is personal: one open set per person, per server. Starting a second one while one is open is refused by name — a second set would record nothing, because every save goes to the newest open set. Two people can each have their own open set on the same DEV.',
      },
      {
        heading: 'Review and note',
        body: 'Open a set to see its changes grouped by object, with **View change** on each entry showing that object before and after. The note records why the work exists. **Close** runs the model tests and records the result, then DEV writes its model into Git as one commit (the DEV After Close commit).',
      },
      {
        heading: 'Two people, same object',
        body: 'There is no merge inside one object. If two people edit the same TI process, DEV keeps the last save. You cannot remove one object from a change set. Stop before building or deploying anything, compare both intentions, have one person save the agreed final process, then ship one set that carries it. Other work in the second set can ship afterwards, once the process no longer differs from the target.',
      },
      {
        heading: 'Deploy',
        body: "Deploy is its own tab, and a single set can go to more than one target — each target gets its own release and its own approval. Start at **Deploy → Ready to deploy**, choose the target in **Ready for**, and open the set. An open set first runs **Tests & close**; a closed set skips that and starts at Check (three steps, not four).",
      },
      {
        heading: 'After the deploy',
        body: 'The deploy finishes as **Awaiting sign-off**. On the set row, **I tested this on <target>** records who used it and when. That sign-off is part of the record, with the approval and the report.',
      },
      {
        heading: 'Statuses',
        body: 'Open, closed and waiting, deployed, retired (never ships), or carried by an older whole-server release. **Resume** only works for a closed, undeployed, non-retired set, and is refused while another set is open.',
      },
    ],
    docs: [
      { label: 'How TM1 deploys work', href: 'https://falconbi.github.io/articles/how-tm1-deploys-work/' },
    ],
  },

  deploy: {
    title: 'Deploy',
    sections: [
      {
        heading: 'The menu',
        body: '**Ready to deploy** is the queue, filtered by target. **History** is the record of every deploy. **Lenses** ships the web screens built on the model. **Drift** asks whether the target changed since its last deploy. **Model health** runs the model checks and readiness scan. **Sync DEV** copies the target\'s own changes back to DEV. **GitHub setup** links a server to its repository. **Admin** holds the resets and the restore record.',
      },
      {
        heading: 'Ready to deploy',
        body: 'The top panel is sets still open; the bottom is closed sets waiting for a target, each showing its tests and the DEV After Close commit the release will be built from. Choose the target in **Ready for** — a set already on TEST is still listed for PROD.',
      },
      {
        heading: 'Pre-deploy is read-only',
        body: 'Four steps, and nothing on the target changes during any of them. **Check** asks: is the target idle, has it changed since the last deploy, what does it have that DEV does not. **Tests & close** runs the logic checks and closes the set (skipped for an already-closed set). **Build release** makes the one commit. **Review** is the plan.',
      },
      {
        heading: 'Build release',
        body: "A release is the target's current copy of the objects this set touches, plus only this set's recorded changes. Code — rules, processes, cube structures — comes from DEV. The target's own additions are kept and listed under **From <target>**. Build stops when another change set shares a rule, process, cube, view or subset with this one, and names it.",
      },
      {
        heading: 'Review',
        body: 'Review compares the release with the target as it is now: deletes, changes, and the plan object by object. **View change** on any object shows the target\'s file against the release\'s — for a dimension, in words: elements added, removed, links and weights. It stops and asks for an explicit yes when the release would remove elements or change an element\'s type, because TM1 clears the values stored against a leaf that becomes a consolidation.',
      },
      {
        heading: 'Deploy',
        body: 'The approval is a tick bound to that release commit — a rebuilt release must be approved again. Then, in order: idle check, deploy lock, drift check, **Save Data**, **}IDE.Backup** zips the data folder beside it, the target pulls the release (all or nothing), the IDE writes recorded attribute values, applies subsets and views, runs deletes in dependency order, restores the target\'s chore switches, reprocesses feeders of changed cubes, and verifies every object landed.',
      },
      {
        heading: 'After it',
        body: '**Done — <target> is up to date**, then the target\'s own logic checks. The deploy then sits at **Awaiting sign-off** until someone signs it on the set row. The report — approval, commits, checks, drift, every element removed, the backup — is written into the target under `Applications/Governance`, so any IDE pointed at that server sees the same record.',
      },
      {
        heading: 'When DEV and the target differ',
        body: "**The target's own changes are kept.** A rule, a process or a cube structure changed on the target stops the next deploy: code goes through DEV. Data is carried, because the release starts from the target's own copy.",
        table: {
          columns: ['What you see', 'What it means', 'What you do'],
          rows: [
            ['The target has an element, subset or view DEV does not', 'The deploy keeps it', 'Nothing — it stays, and Build lists it under From <target>. Sync DEV if DEV needs it.'],
            ['DEV has something the target does not', 'That is your change', 'Build → Review → Deploy.'],
            ['Both changed the same thing differently', 'A conflict; there is no default', "Take the target's (Sync DEV) or keep DEV's (the deploy carries DEV's version)."],
            ['The target changed a rule or process', 'Edited by hand on the target', 'Carry it back to DEV, close that as a change set, deploy it.'],
            ['The target changed a cube structure', 'A deploy must not guess', 'Make the change on DEV in a change set, then deploy it.'],
            ['The target changed a chore schedule', 'Offered', 'A set that changed the same chore stops the release; otherwise the target keeps its schedule and switches.'],
            ['The target changed a subset or view the set owns', 'Conflict', 'The deploy refuses rather than guessing which version wins.'],
          ],
        },
      },
      {
        heading: 'Sync DEV',
        body: "Copies the target's own changes onto DEV in a separate `sync` set that is never deployed. Refused while any change set is open on DEV. A copied chore lands switched off.",
      },
      {
        heading: 'Recovery',
        body: '**Admin → A deploy went wrong and the target was restored.** Restore the data folder on the server, then record which backup: the IDE moves the release branch, the deploy note and the attributes to that backup\'s tag, marks the deploy reverted, and the set returns to waiting. **Admin → Prepare DEV for restore** refuses while any set is open, because the restore would lose it.',
      },
    ],
    docs: [
      { label: 'How TM1 deploys work', href: 'https://falconbi.github.io/articles/how-tm1-deploys-work/' },
      { label: 'Deploying Lenses', href: 'https://falconbi.github.io/articles/deploying-lenses/' },
    ],
  },


  gitdrift: {
    title: 'Drift (live-<target>)',
    sections: [
      {
        heading: 'What this is',
        body: 'Has the target changed since it was last deployed to? The target writes its own copy into Git as **live-<target>**, the IDE refreshes **attrs-<target>**, and both are compared with the commit the target last received. Same is clean; different is drift, listed object by object. Read-only.',
      },
      {
        heading: 'What blocks and what is carried',
        body: 'A rule, a process or a cube structure changed on the target is code, and stops the next deploy. Data — elements, subsets, views, chores — is carried: the release starts from the target\'s own copy, so the change survives. Drift on an object the release does not touch is skipped by the pull.',
      },
      {
        heading: 'Why run it by hand',
        body: 'To see whether a deploy will stop before starting one; to see what the target has done on its own before deciding to sync it to DEV; and to know what a release will have to carry.',
      },
      {
        heading: 'Recovery is not here',
        body: 'Restoring a target after a bad deploy is **Admin → A deploy went wrong and the target was restored**: the data folder is restored on the server first, then the backup is recorded here in the IDE.',
      },
    ],
    docs: [
      { label: 'How TM1 deploys work', href: 'https://falconbi.github.io/articles/how-tm1-deploys-work/' },
    ],
  },

}
