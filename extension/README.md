# Stepwise for Azure DevOps (spike)

A throwaway browser extension to answer two questions: can a single paste fill in an ADO Test Case,
and can a Test Case come back into Stepwise the same way, without using ADO's API? Both can.

## Try it

Load it: in Chrome or Edge, open `chrome://extensions` (or `edge://extensions`), turn on
**Developer mode**, choose **Load unpacked** and pick this `extension/` folder.

**Stepwise → ADO**

1. In Stepwise (`npm run dev`), open a case, go to **Export** and click **Copy for the browser
   extension**.
2. In ADO, open a new Test Case (`…/_workitems/create/Test%20Case`), click in the Title and press
   ⌘V (Ctrl+V). The title, steps and description fill in. Check it over and press **Save** yourself.

**ADO → Stepwise**

1. In ADO, open a saved Test Case and click **Copy for Stepwise** (bottom right).
2. In Stepwise, press ⌘V (Ctrl+V). It adds the case with its ADO ID, area, priority, state, assigned
   to and tags. If a case with that ADO ID is already there, Stepwise opens it and changes nothing.

## How it works

- Each direction puts the case on the clipboard as HTML with the case as JSON in a hidden attribute
  (`data-stepwise-case` towards ADO, `data-stepwise-ado-case` back), plus readable text. A paste
  anywhere else just shows the case.
- `payload.js` has the extension's side of both formats, with no DOM, so `test.js` checks it against
  `toExtensionClip` and `decodeAdoClip` in `src/core.js`.
- `content.js` runs on `dev.azure.com` / `*.visualstudio.com`. To fill a form it types into ADO's
  own controls the way you would: the title input, each row of the steps grid, then the Description
  on the Summary tab. To copy a case it reads the same controls (switching to Summary and back for the
  Description). No API, no token, no network calls of its own, and it never saves.
- Clipboard contents can come from any web page, so both ends treat payloads as untrusted: the shape is
  checked, and HTML is rebuilt in an inert document. The extension keeps only text and
  `strong`/`b`/`em`/`i`/`br`/`p`/`div` with no attributes; Stepwise turns it into its own Markdown
  with the same converter its editor uses.

## What the spike showed (Nov 2026, dev.azure.com)

- Filling: title, steps (with bold, italics and line breaks) and description all land in the work
  item's real fields (`System.Title`, `Microsoft.VSTS.TCM.Steps`, `System.Description`), not just on
  screen. ADO marks steps with an expected result as validate steps on its own. 3 steps took 0.7 s;
  30 steps took 4.3 s, all exact.
- The steps grid saves a cell from its own blur handler, and only for the cell its focus handler
  saw. A tab without window focus doesn't get those events, so `content.js` sends them itself then.
- Copying: a saved case's steps grid shows every step's HTML, and the ID, title, area, priority, state
  and assigned to are all on the form. **Copy for Stepwise** read work item 1001 exactly, and the
  hidden attribute survived the browser's write to the macOS clipboard (Chrome adds a `<meta charset>`
  in front, which is fine).
- End to end on macOS with Edge and the unpacked extension: a case with a block, bold, italics, a
  two-line expected result, a literal `*`, a repeat step and preconditions went from Stepwise into a
  new Test Case with one ⌘V, and saved as work item 1002 with all five steps, the formatting and
  the description intact. Copy for Stepwise on the reloaded work item read it all back exactly, and
  pasting into Stepwise offered to link it to the case it came from; linking only set `ado_id`.
- After loading (or reloading) the extension, reload ADO tabs that were already open: the extension
  only runs on pages opened after it was loaded.
- Not sent to ADO: tags, area, priority and assigned to (only title, steps and description fill in).
- Not checked yet: Windows and Linux, Chrome, tags read from ADO (1002 has none), shared steps,
  read-only forms, and a work item opened as a dialog from a board.

## Not in the spike

- Updating a test case that already has steps, in either direction (both refuse).
- Shared steps: on the form they're one row with the shared step's title, so they'd come in as a
  plain step. Making them a Stepwise block needs the shared step's own work item.
- Parameters (`@name`), attachments, and formatting beyond bold and italics.
- Links to requirements. The form's Related Work control could probably be read and driven the same
  way; this is the one place the API would be a clear win.
- Writing the new work item's ID back into the case after Save.
- Importing a whole suite: Test Plans' CSV export is the better route for that.
- Self-hosted Azure DevOps Server URLs, the work item form opened as a dialog from a board, packaging
  for the Chrome Web Store / Edge Add-ons.
