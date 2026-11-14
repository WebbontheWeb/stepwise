# Stepwise for Azure DevOps

A browser extension that moves test cases between Stepwise and Azure DevOps (ADO) by filling in
and reading ADO's own Test Case form. It never calls ADO's API, has no access token, makes no
network calls of its own, and never presses Save: you check the form and save it yourself.

Works in Chrome, Edge, Arc, Brave, Vivaldi and other Chromium browsers. Safari and Firefox can't
run it; Stepwise's cell-by-cell copy mode is the route there.

## Install (until it's in the browser stores)

1. Open the browser's extensions page (`chrome://extensions`, `edge://extensions`, …), turn on
   **Developer mode**, choose **Load unpacked** and pick this `extension/` folder.
2. That's it: the extension adds itself to ADO tabs that are already open. If a tab says otherwise,
   the Stepwise icon in the toolbar has a **Reload this tab** button.
3. In Stepwise, **Send to ADO ▾ → Set up the browser extension…** walks through choosing your ADO
   project address and browser, and checks it works.

## How it works

One rule: **paste brings a case in, a click takes one out.**

- **Send to ADO** in Stepwise copies the case and opens a new Test Case (or the linked work item) in
  the browser you chose, with tags, area, priority, assigned to and state already filled in from
  the page address. Press ⌘V (Ctrl+V) anywhere on the page: the extension fills the title, steps and
  description.
- On a Test Case that already has steps, ⌘V shows a review first ("Update #1002 from Stepwise? Steps:
  1 changed, 1 added") and then rewrites only what differs, adding or deleting steps at the end.
- The **Stepwise button** in the work item's toolbar, left of Save, always says what's next:
  "⌘V to fill from Stepwise", "Filling 3 of 12… Stop", "Filled from Stepwise — check and Save",
  "✓ #1003 — Copy ID for Stepwise" after you save, and "Copy for Stepwise" on a saved Test Case.
- After you save a case sent from Stepwise, **Copy ID for Stepwise** puts a small receipt on the
  clipboard; ⌘V in Stepwise links the case to its new ID.
- **Copy for Stepwise** copies a saved Test Case; ⌘V in Stepwise adds it, links it, or (if it's
  already there) shows what changed in ADO and updates it.

Everything crosses on the clipboard as HTML with a hidden data attribute next to a readable copy,
so a paste anywhere else just shows text:

| Attribute | From → to | Written by | Read by |
| --- | --- | --- | --- |
| `data-stepwise-case` | Stepwise → ADO (a case, or the set-up check) | `toExtensionClip`, `toExtensionCheck` in `src/core.js` | `decodePayload` in `payload.js` |
| `data-stepwise-receipt` | ADO → Stepwise (a saved case's ID, or "the check worked") | `encodeReceipt`, `encodeCheckOk` in `payload.js` | `decodeReceipt` in `src/core.js` |
| `data-stepwise-ado-case` | ADO → Stepwise (a Test Case) | `encodeAdoCase` in `payload.js` | `decodeAdoClip` in `src/core.js` |

`test.js` runs each writer through its reader. Clipboard contents can come from any web page, so
both ends treat them as untrusted: shapes are checked, file names and IDs must look like file names
and IDs, and HTML is rebuilt in an inert document keeping only text and basic formatting.

## Files

| File | What it is |
| --- | --- |
| `manifest.json` | Manifest V3; asks only for the two ADO sites and `scripting` |
| `background.js` | Adds the extension to ADO tabs open at install; marks the icon on tabs where it's running |
| `content.js` | Everything on ADO's pages: the toolbar button and panel, filling and updating the form, reading it |
| `payload.js` | The clipboard formats (no DOM, so `test.js` can run it) |
| `popup.html`, `popup.js` | The toolbar icon's popup: running on this tab, or Reload |

## What's been checked (Nov 2026, dev.azure.com, macOS)

- In Edge with the unpacked extension: a case went from Stepwise into a new Test Case with one ⌘V,
  saved as 1002 with every step, the formatting and the description intact, and came back exactly.
- On live ADO: the toolbar button mounts left of Save; a new Test Case opened with fields in its
  address keeps them (title, tags, priority, area, assigned to, state); filling, saving (the page
  moves to `/_workitems/edit/<id>` without reloading) and **Copy ID for Stepwise** produce a receipt
  Stepwise decodes; an update review on an existing case counts changed and added steps correctly
  and rewrites, empties, adds and deletes steps through the grid's own commands (then ADO's Revert
  undoes it all).
- The steps grid saves a cell from its own blur handler, and only for the cell its focus handler
  saw. A tab without window focus doesn't get those events, so `content.js` sends them itself then.

Not checked yet: Windows and Linux; a work item opened as a dialog from a board; shared steps and
read-only forms (both are refused, but the detection of shared-step rows is a guess); the set-up
check's automatic clipboard write in a real browser (it falls back to a button).

## Not done

- Tags, area, priority and assigned to on **updates** (new cases get them from the page address).
- "Changed in both places" warnings: an update always shows the difference and lets you decide.
- Shared steps as Stepwise blocks, parameters, attachments, formatting beyond bold and italics.
- Self-hosted Azure DevOps Server addresses, Firefox, store packaging.
- Links to requirements: the one place ADO's API would be a clear win.
