# Stepwise for Azure DevOps (spike)

A throwaway browser extension to answer one question: can a single paste fill in an ADO Test Case,
without using ADO's API? It can.

## Try it

1. In Chrome or Edge, open `chrome://extensions` (or `edge://extensions`), turn on **Developer mode**,
   choose **Load unpacked** and pick this `extension/` folder.
2. In Stepwise (`npm run dev`), open a case, go to **Export** and click **Copy for the browser
   extension**.
3. In ADO, open a new Test Case (`…/_workitems/create/Test%20Case`), click in the Title and press
   ⌘V (Ctrl+V). The title, steps and description fill in. Check it over and press **Save** yourself.

## How it works

- Stepwise puts the case on the clipboard as HTML with the case as JSON in a hidden
  `data-stepwise-case` attribute, plus readable text. Without the extension, a paste just shows the case.
- `content.js` catches that paste on `dev.azure.com` / `*.visualstudio.com` and types into ADO's own
  form the way you would: the title input, each row of the steps grid, then the Description on
  the Summary tab. No API, no token, no network calls of its own, and it never saves.
- Any web page can put a `data-stepwise-case` payload on the clipboard, so the extension treats it
  as untrusted: it checks the payload's shape and rebuilds every HTML field in an inert document,
  keeping only text and `strong`/`b`/`em`/`i`/`br`/`p`/`div` with no attributes.

## What the spike showed (Nov 2026, dev.azure.com)

- Title, steps (with bold, italics and line breaks) and description all land in the work item's real
  fields (`System.Title`, `Microsoft.VSTS.TCM.Steps`, `System.Description`), not just on screen.
  ADO marks steps with an expected result as validate steps on its own.
- 3 steps took 0.7 s; 30 steps took 4.3 s, all exact.
- The steps grid saves a cell from its own blur handler, and only for the cell its focus handler
  saw. A tab without window focus doesn't get those events, so `content.js` sends them itself then.
- Not checked yet: the real clipboard into a real Chrome/Edge (the built-in test browser doesn't
  fire paste events for ⌘V). That's step 3 above.

## Not in the spike

- Updating a test case that already has steps (it refuses).
- Links to requirements. The form's Related Work control could probably be driven the same way;
  this is the one place the API would be a clear win.
- Writing the new work item's ID back into the case after Save.
- Self-hosted Azure DevOps Server URLs, the work item form opened as a dialog from a board, packaging
  for the Chrome Web Store / Edge Add-ons.
