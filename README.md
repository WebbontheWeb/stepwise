# Stepwise

A desktop editor for Azure DevOps manual test cases that works with your AI assistant. Test cases
are plain Markdown files in a folder you choose, so Claude or Codex can read, review and draft them
(including from a recording of you talking through a test session), git can track them, and
teammates can share them. Runs on macOS, Windows and Linux.

## Install

Download the installer for your computer from the
[Releases](https://github.com/WebbontheWeb/stepwise/releases) page:

- **macOS**: the `.dmg` (`aarch64` for Apple Silicon, `x64` for Intel). Drag Stepwise to Applications.
- **Windows**: the `.msi` or the `-setup.exe`.
- **Linux**: the `.AppImage` (make it executable and run it), `.deb` or `.rpm`.

The builds aren't code-signed yet, so the first launch needs an extra step:

- **macOS**: open Stepwise once, then go to System Settings → Privacy & Security and choose
  **Open Anyway**. If macOS says the app "is damaged", that's the download quarantine on an unsigned
  app; run `xattr -dr com.apple.quarantine /Applications/Stepwise.app` in Terminal and open it again.
- **Windows**: if SmartScreen stops it, choose **More info** → **Run anyway**.

### Build it yourself

You need [Node.js](https://nodejs.org) 18 or later, [Rust](https://rustup.rs), and the
[Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for your system (Xcode Command Line
Tools on macOS, the Microsoft C++ Build Tools and WebView2 on Windows, WebKitGTK on Linux).

```sh
npm install
npm run build
```

The app ends up in `src-tauri/target/release/bundle/` (on macOS, `macos/Stepwise.app` and a `.dmg`).
`npm run dev` runs it from source while you work on it.

## Start

1. Open Stepwise. It starts with a sample project kept inside the app, so you can try things out.
2. Click **Open your own folder** at the bottom of the sidebar and pick (or create) a folder for your
   real test cases. Stepwise adds `cases/`, `blocks/`, `stepwise.json`, and files that let an AI
   assistant work on the cases with you (see below). After that, every edit is saved to the files
   automatically.

If a file changes on disk while you have unsaved edits to it (an AI assistant, a teammate or a sync
service got there first), Stepwise doesn't overwrite it: it asks whether to keep your version or the one on
disk.

### Switching between folders

Click the folder name at the top of the sidebar (or press **⌘O**, **Ctrl+O** on Windows and Linux) to switch
between the folders you've opened, for example one per client. Each folder remembers which case you
had open, and Stepwise reopens the last folder when it starts. You can rename entries (handy when two
folders share a name) or remove them from the list; removing never touches files.

The list (and each folder's unreviewed changes, under `reviews/`, and your choice of AI assistant,
in `settings.json`) is saved in Stepwise's own settings folder, never in a repository or a test case
folder:

| System | Settings folder |
| --- | --- |
| macOS | `~/Library/Application Support/io.github.webbontheweb.stepwise/` |
| Windows | `%APPDATA%\io.github.webbontheweb.stepwise\` |
| Linux | `~/.config/io.github.webbontheweb.stepwise/` |

## Your data stays separate from the app

This repository contains only the app and fictional demo data. Your test cases never live here:

- **Real test cases** are saved in the folder you open. Keep that folder somewhere else (its
  own private repo, a shared drive, or just your machine). This repo's `.gitignore` excludes `cases/`,
  `blocks/`, `transcripts/`, `runs/`, `stepwise.json` and CSV exports just in case.
- **Changes waiting for review** are the one exception: until you keep or undo them, copies of
  the changed files' text (before and after) are kept in Stepwise's settings folder (above). They're
  deleted once reviewed, and when you remove the folder from the list. On Windows that settings
  folder is in roaming AppData, which some organizations sync.
- **Demo mode** edits and test runs are kept in the app's local storage, not in any file.
- **A test run you haven't finished** is kept in the app's local storage too, until you save or
  discard it. It's also deleted when you delete its test case or remove the folder from the list.
- **Your list of folders** is kept in Stepwise's settings folder (above).
- **Stepwise itself makes no network calls.** No analytics, no CDNs, no uploads. Links to ADO open
  in your browser only when you click them, using the project URL you set. Work with AI opens your
  own Claude or Codex app, which talks to Anthropic or OpenAI as it always does.
- **The browser extension talks to Stepwise on your computer only**, through the browser and a
  private file in Stepwise's settings folder that only your user account can open (on Windows, a
  private pipe that refuses connections from other accounts and other computers). Nothing listens
  on the network. The extension never calls ADO's API, holds no token, and never presses Save.
- **Demo data** (`src/sample.js`) is a made-up expense-report app ("Expense Hub").

## Writing steps

- Under the title are the case's state and whether it's in ADO, then its description and
  preconditions; click any of them to edit it in place. Everything else about the case (priority,
  suite, area path, assigned to, tags, ADO ID, links) is on the **Details** tab on the right.
- When blocks or repeats make ADO's step numbers differ from yours, an **In ADO** column shows the
  number each step gets there.
- **Focus**, next to Duplicate and Delete above the title (**⌘\\**, **Ctrl+\\** on Windows and
  Linux), hides both side panels so the case gets the whole window, and brings them back. It's
  highlighted while it's on. You can also hide each one on its own: the
  button at the top of the sidebar, and the button at the end of the details panel's tabs. A hidden
  details panel leaves a slim rail with its tabs (and the number of problems Checks found); click
  one to slide the panel out over the editor. Stepwise remembers what you hid.
- **⌘↵** adds a step below, **⌥↑ / ⌥↓** moves a step, or drag the handle left of its number. On
  Windows and Linux use Ctrl and Alt. Hover a step (or Tab past its expected result) for insert,
  duplicate and delete, at the end of its row. The
  keyboard button at the end of the row of add buttons lists every shortcut.
- **⌘B** and **⌘I** make text bold or italic in steps, expected results and descriptions. It's
  saved as Markdown (`**bold**`) and survives a paste into ADO.
- **Use block** inserts a reusable set of steps (like ADO Shared Steps, but easier to edit). The step
  shows as one bar with the block's name: click the name to pick another block (type to search,
  arrow keys and Enter work too), the arrow at its start to expand its steps in place, and **Edit**
  to edit the block itself. **Back** at the top of the block (**⌘[**, **Ctrl+[**) returns you to the
  case and the step you left from.
- **Repeat steps** points at an earlier range ("repeat steps 3–4 as a manager"); pick the first and
  last step the same way. It follows the steps it points at, so the numbers stay right when you
  insert, delete or move steps.
- Click step numbers (Shift-click for a range) to select steps, then **Make reusable block** or
  **Repeat at end**.

## Running a test

**Run test**, above a case's title, takes you through the case one step at a time. Blocks and repeats
are written out in full, so you see every step you actually do.

- **Pass**, **Fail** and **Skip** (**P**, **F**, **S**) record how the step went. Pass and Skip move
  on to the next step. Fail stays, so you can write what happened instead; **⌘↵** (**Ctrl+↵**) then
  moves on.
- **N** adds a note to any step. **↑** and **↓**, or a click on a step, go back to one or ahead, and you
  can change its result.
- **Pause** goes back to the case. The run is kept, even if you close Stepwise, and **Resume run**
  picks it up where you left it. If the case changes in the meantime, the run keeps the steps it
  started with and offers to start again with the new ones.
- The pin keeps Stepwise above other windows during a run, so it can sit next to what you're testing.

After the last step (or when you choose **Finish**), you see the counts and the steps that failed, were
skipped or have a note. Stepwise suggests **Failed** if a step failed and **Passed** if every step passed;
otherwise you choose between Passed, Failed and **Blocked**. Add where you ran it if you like, then
**Save run**.

Each run is saved as a Markdown file in `runs/` in the test case folder, with the steps as they were at
the time, so teammates and your AI assistant can read it. Anyone who can open the folder can read your
notes. A case's **Details** tab lists its runs, its header shows the last one, and **Requirements
coverage** shows the last run of every case. Open a run to run the case again or **Copy summary**, which
puts the results on the clipboard for a bug or a message.

Runs stay in Stepwise: they aren't sent to ADO.

## Links

The **Details** tab holds the requirements a case covers (ADO work item IDs) and related test cases.
Related links show on both cases. **Requirements coverage** shows which requirements have cases.
Set your ADO project URL under Settings to make IDs clickable; they open in the browser chosen
under *Open ADO in*.

ADO's paste and CSV import don't carry links, so these stay in Stepwise. Add them in ADO by hand if
you need them there.

## Getting cases into ADO

**Send to ADO** in the top bar sends the open case. The first time, Stepwise asks how you want to
send cases (you can change it in Settings, under *Send to ADO uses*):

- **With the browser extension** (Chrome and Edge). Stepwise opens ADO in your browser: the case's
  own work item if it has an ADO ID, otherwise a new Test Case with its tags, priority, area path,
  assigned to and state already filled in. The extension fills in the title, steps and description
  by itself (the Stepwise button next to Save shows **Filling 7 of 12… Stop**), and you check it and
  press Save. The new ADO ID comes straight back to Stepwise and the case header changes to **ADO
  #1234**. If a cell still says TODO, Stepwise asks first.

  For a case that's already in ADO, Send to ADO opens its work item and the extension shows what
  will change ("Update #1002 from Stepwise? Steps: 2 changed, 1 added"). Nothing is typed until you
  click **Update**; you still press Save.
- **Cell by cell** (no extension needed): copy mode. A strip under the steps shows the next cell,
  with Back, Copy and Skip, and the row it comes from is highlighted in the editor. Each Copy copies
  the next cell (title, then each step's action and expected result, then the description); empty
  cells are skipped. When every cell is done, type the new work item's ID into the strip and it's
  saved in the case. Two optional helpers, both off until you turn them on in the strip and
  remembered for next time:
  - **Keep on top** keeps Stepwise above other windows, so a narrow Stepwise can sit over the
    browser.
  - **A copy shortcut** copies the next cell from any app, so you never leave ADO: press it, paste,
    Tab, press it again. Choose ⌃⌥⌘C, ⌃⌥⌘N or ⌃⌥⌘J on a Mac, or Ctrl+Alt+Shift+C, Ctrl+Alt+Shift+N or
    Ctrl+Shift+F9 on Windows and Linux. Stepwise listens for that one shortcut only while copy mode
    is on. Global shortcuts don't work on Linux desktops that use Wayland (Stepwise says so when you
    try), and some Wayland desktops also ignore Keep on top.

  A cell with a TODO is never copied on the first press: the strip (and, with the shortcut, Stepwise
  coming to the front) tells you, and a second press copies it anyway.

The menu next to Send to ADO has both ways whatever you chose, **Get a case from ADO…**, **Get
changes from ADO #1234** (for a linked case), **Export CSV**, **Browser connection…** and **Browser**
(which browser ADO opens in). Every ADO link Stepwise opens uses that browser; Safari and Firefox
can't run the extension, so they're marked "cell by cell only".

### Connecting the extension

1. Install the extension in Chrome or Edge (for now: open the browser's extensions page, turn on
   Developer mode, choose **Load unpacked** and pick the `extension/` folder; **Browser connection…**
   has a button that shows you the folder). The browser asks for one extra permission:
   *"Communicate with cooperating native applications"*.
2. In Stepwise, **Send to ADO ▾ → Browser connection…** → **Connect**. This tells Chrome and Edge
   that the Stepwise extension, and nothing else, may reach Stepwise on this computer (on Windows,
   through an entry in your part of the registry). It needs no admin rights, and **Disconnect**
   undoes it.
3. **Check the connection** opens your ADO project; the extension says hello and Stepwise shows
   **Connected ✓** with the browser and the extension's version.

The extension and Stepwise talk to each other directly on your computer: no network, no port. The
extension can ask Stepwise only for the case you're sending, the case and folder you have open, and
whether an ADO ID is linked to a case here. Stepwise must be open; if it isn't, the extension's
popup offers **Open Stepwise**, and an ID saved meanwhile is handed over the next time it's open.

**If your browser can't connect** (some organisations don't allow extensions to talk to apps), the
extension uses copy and paste instead: Send to ADO
copies the case, you press ⌘V (Ctrl+V) on the Test Case, and after Save you click **Copy ID for
Stepwise** and press ⌘V in Stepwise. Choose it in Settings (*Browser extension, with copy and
paste*) or from Browser connection.

A case's **Preview** tab shows exactly what every route sends, numbered the way ADO numbers it, so
"Repeat steps" stays correct. Click any cell to copy just that cell. Choose how blocks go out:
written out every time, written out once with later uses turned into "Repeat steps 3–5", or as one
step naming the block. Repeats either say "Repeat steps 3–6" or are written out again. Under **With
Test Plans access**:

- **Copy for ADO grid**: in Test Plans, open the suite, switch to Grid view, click the first empty
  Title cell and paste.
- **CSV**: for Test Plans' *Import test cases from CSV*. **Export CSV** in the Send to ADO menu
  exports many cases at once; Stepwise asks where to save the file. Put the new ADO IDs into the
  cases afterwards so later CSVs update them instead of creating duplicates.

In narrower windows (say, side by side with ADO) the case list (at 1000 px and below) and the
details panel (at 1240 px and below) slide in from the edges instead of taking room from the steps,
so the Preview tab stays one click away on the rail.

### Getting cases from ADO

With the extension, on a saved Test Case in ADO, click **Send to Stepwise** (the Stepwise button
next to Save, or the extension's icon in the browser toolbar): it goes straight into the folder
Stepwise has open. Or, in Stepwise, choose **Get a case from ADO…** (in the Send to ADO menu and under
the **+** at the top of the case list) and type its ID or paste its link; Stepwise opens it and the
extension reads it. A case that isn't here yet is added with its ADO ID. One that is (same ADO ID) is
compared with what Stepwise would send: Stepwise lists what changed in ADO ("Step 4 expected result
changed · Step 6 added · State: Design → Ready"), shows the changes to the case file if you ask, and
updates the case when you choose **Update** (with Undo). **Get changes from ADO #1234** does the same
for the open case. Steps that come from a block or a "Repeat steps" can't be written back, because
ADO only has the written-out text: they're listed as not applied, with a link to the block.

## Working with AI

Stepwise doesn't run an AI assistant itself. **Work with AI** in the top bar opens your test case
folder in the assistant you already use, signed in to **your own account and subscription**:

| Assistant (Settings → AI assistant) | Opens | Link it uses |
| --- | --- | --- |
| **Claude (desktop app)** | A new Claude Code session in the Claude app. Claude asks you to confirm the folder. | `claude://code/new?folder=…&q=…` |
| **Claude Code (terminal)** | A new terminal window running `claude` in the folder. | `claude-cli://open?cwd=…&q=…` |
| **Codex** | A new chat in the Codex app, in the folder. | `codex://new?path=…&prompt=…` |

The choice is kept in Stepwise's settings folder, not in your test case folder. From the same dialog
you can start with a prompt already typed in. Nothing is sent until you read it and send it:

- **Review this case** and **Review all cases**: checks steps, expected results, preconditions and
  coverage, then asks which fixes to make. The Checks tab has a **Review this case with AI** button.
- **Draft cases from a user story**: paste the story after the prompt.
- **Find steps worth reusing**: repeated steps that could become blocks.
- **New cases from transcript**: see below.

Each prompt is one line that points at a workflow in the folder's `AGENTS.md`, so Claude and Codex
follow the same steps and the prompt fits in a link.

If the assistant isn't installed, Stepwise says so and links to where to get it. Claude Code's
`claude-cli://` links work once you've run `claude` in a terminal and sent it a message: that's when
Claude Code registers them.

### New cases from a transcript

Narrate what you do and see while you test on a device, record it, and get a transcript (any
recorder or dictation app). Then choose **Work with AI** → **New cases from transcript**, give the
session a title, and paste the transcript or drop the text file (`.txt`, `.md`, `.vtt`, `.srt`) on
the box. Stepwise saves it as `transcripts/<date>-<title>.md` in the test case folder (never
replacing an earlier one) and opens the assistant with a prompt pointing at that file. A long
transcript wouldn't fit in a link, and the file keeps a record of the session.

Because the transcript is saved in the test case folder, anyone who can open that folder can read
it. If the folder is a git repository (perhaps one shared with a client), the dialog says so and
offers to add `transcripts/` to that folder's `.gitignore`. It only does that if you tick the box.

The assistant follows the "Cases from a transcript" workflow in `AGENTS.md`: it splits the session
into cases in Stepwise's format, reuses your blocks, uses repeat steps where you repeated a sequence,
sets `state: Design`, never invents an expected result (it writes `Expected: TODO: what should
happen?` instead), and lists its open questions. It shows you the plan before writing any files.

Stepwise finds those TODOs for you (and `???`, the hand-written kind). Steps with one get
an amber dot, Checks lists each one (so the case gets a warning triangle in the sidebar), and the steps
heading counts them. **Next TODO** (**⌘⇧T**, **Ctrl+Shift+T** on Windows and Linux) goes to each in
turn and selects the TODO, ready to type over. Copy one cell at a time won't copy a cell with a
TODO on the first press; press again to copy it anyway.

### Which links were checked where

| | macOS | Windows | Linux |
| --- | --- | --- | --- |
| Claude (desktop app) | Checked (Claude 2.42304): opens a session in the folder after you confirm it | Supported by Claude, not tested | Not tested, and we don't know of a Claude desktop app for Linux: Stepwise says so if nothing handles the link |
| Claude Code (terminal) | Checked (Claude Code 2.1.302): Terminal opens with `claude` in the folder and the prompt passed in, after its folder-trust question | Supported by Claude Code, not tested | Supported by Claude Code, not tested |
| Codex | Opens the Codex app (inside ChatGPT 26.1013); folder and prompt not checked on screen | Codex app exists, not tested | No Codex app yet: Stepwise says so |

On Windows and Linux Stepwise first checks that something handles the link (the registry, or
`xdg-mime`), so a missing app gives a message instead of nothing happening.

### Reviewing outside changes

Stepwise watches `cases/`, `blocks/` and `stepwise.json`. When an AI assistant, a teammate or git
changes a file, Stepwise reloads it straight away, marks it **updated** in the sidebar, and lists it
under **Outside changes**. There you see each file's changes line by line and choose **Keep** or
**Undo** (or **Keep all** / **Undo all**). Undo puts the file back as it was: it rewrites a changed
file, deletes a new one, or restores a deleted one. Editing a changed file in Stepwise keeps its
change. Changes waiting for review are kept per folder, so they're still there after you switch
folders (including changes made in a folder you've switched away from) or restart Stepwise.

### What Stepwise adds to a folder

- `AGENTS.md`: the file format, rules for writing good test cases, how to work in the folder, and
  the workflows the prompts use (review cases, draft cases from a user story, find steps worth
  reusing, cases from a transcript). Claude Code, Codex and other AI tools read this file.
- `CLAUDE.md`: a one-line pointer so Claude Code loads `AGENTS.md`.
- `.claude/commands/`: `/audit`, `/draft-case`, `/find-blocks` and `/from-transcript`, which run those
  workflows when you type them in Claude Code.
- `transcripts/`: only when you save a transcript.
- `runs/`: only when you save a test run.

Setting up a new folder adds them; for a folder that already has test cases, Stepwise asks once and
remembers your answer. It doesn't put back files you delete, so you can edit or remove them to suit
your team. When a new version of Stepwise changes these files, it offers the update once: files it
wrote that nobody edited are replaced, an edited `AGENTS.md` keeps your text and gets the new
workflows added at the end, and anything else is left alone. Settings has a link to add or update
them at any time.

The **Checks** tab catches structural problems (missing expected results, broken references,
duplicate titles) as you type.

## Known gaps

- The builds aren't code-signed or notarized yet (see Install).
- ADO's grid view paste has been built from the documented format. If your title lands in the
  wrong place, switch "Title when pasting" under With Test Plans access on the Preview tab.
- The CSV columns follow ADO's test case export. If your organization's import complains, compare
  against an export from your own project.

## Files

| File | What it is |
| --- | --- |
| `src/index.html`, `src/styles.css`, `src/app.js` | The app's window |
| `src/core.js` | File format, export, checks, test runs and diffs (no UI) |
| `src/sample.js` | Fictional demo data |
| `src/workspace.js` | The AGENTS.md, CLAUDE.md and commands added to test case folders, and the Work with AI prompts |
| `src-tauri/` | The desktop app (Tauri): files, folder list, file watching, settings, opening the AI assistant and the browser ADO opens in, the browser extension's direct connection (`bridge.rs`), and copy mode's shortcut and Keep on top |
| `test.js` | `node test.js` runs the format, export and workspace file tests; `cargo test` in `src-tauri/` runs the backend's |
| `test-windows.mjs` | Runs the built app with the extension in Edge and Chrome on Windows; CI only, since it changes browser registrations and adds a Windows account |
| `.github/workflows/` | CI, and release builds for macOS, Windows and Linux |

## License

MIT. See [LICENSE](LICENSE).
