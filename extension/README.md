# Stepwise for Azure DevOps

A browser extension that moves test cases between Stepwise and Azure DevOps (ADO) by filling in
and reading ADO's own Test Case form. It talks to the Stepwise app directly on your computer. It
never calls ADO's API, holds no access token, makes no network calls of its own, and never presses
Save: you check the form and save it yourself.

For now: **Chrome and Edge**, on **macOS, Windows and Linux**. Wherever an organisation doesn't
allow extensions to talk to apps, it falls back to copy and paste.

## Install (until it's in the browser stores)

1. Open `chrome://extensions` or `edge://extensions`, turn on **Developer mode**, choose **Load
   unpacked** and pick this `extension/` folder. The browser asks for *"Communicate with cooperating
   native applications"*. It switches itself on in ADO tabs that are already open.
2. In Stepwise: **Send to ADO ▾ → Browser connection… → Connect**, then **Check the connection**.

The extension has a fixed ID, `liochappfbcomaolgaikonipjoihojej` (from the `key` in
`manifest.json`), which is the only extension Stepwise's registration lets in. If you loaded an
earlier copy without that key, remove it and load this one.

## What you see

- **Send to ADO** in Stepwise opens a new Test Case (or the linked one) with a one-time ticket in
  its address. The extension trades the ticket for the case and fills the form by itself, but only
  on an empty, editable new Test Case; otherwise, or with auto-fill turned off in Stepwise, it asks
  first. On a case already in ADO it opens the update review ("Update #1002 from Stepwise? Steps: 2
  changed, 1 added") and types nothing until you click **Update**.
- After you **Save**, the new ID goes straight back to Stepwise (**✓ #1003 — linked in Stepwise**).
  If Stepwise is closed, the extension keeps the ID and hands it over when Stepwise next answers.
- The **Stepwise button next to Save** and the **toolbar icon's popup** offer what the page can do:
  **Fill from Stepwise** (a new Test Case, with the case open in Stepwise), **Send to Stepwise** (a
  saved Test Case that isn't in Stepwise), **Send changes to Stepwise** / **Update from Stepwise** (one
  that's linked). The button also shows progress, Stop, the review and the result.
- When it can't reach Stepwise, both say why: Stepwise isn't open (**Open Stepwise**), this browser
  isn't connected, or the organisation blocks it, in which case copy and paste is used (⌘V of a case
  copied by Stepwise, **Copy for Stepwise**, **Copy ID for Stepwise**).

## How the connection works

```
content.js / popup.js ─runtime message→ background.js ─sendNativeMessage→ the browser starts
`Stepwise chrome-extension://liochappfbcomaolgaikonipjoihojej/` (helper mode, src-tauri/src/bridge.rs)
─one message→ the running Stepwise, over a private socket in its settings folder (mode 0600),
or on Windows a private named pipe
─→ Stepwise's window answers ─→ back the same way
```

- **Connect** writes `io.github.webbontheweb.stepwise.json` into Chrome's and Edge's
  `NativeMessagingHosts` folders for this user. It names the Stepwise executable and allows only
  this extension's ID. The browser enforces that; the helper checks it again.
- On Windows, browsers find that file through the registry instead: Connect writes it to
  `%APPDATA%\io.github.webbontheweb.stepwise\browsers\` and points
  `HKEY_CURRENT_USER\Software\Google\Chrome\NativeMessagingHosts\io.github.webbontheweb.stepwise`
  (and Edge's `Software\Microsoft\Edge\…`) at it. The pipe refuses remote clients and anyone but
  this user, and its name is random and saved in `bridge.pipe` in the settings folder, so another
  account can't guess it.
- Nothing listens on the network. The helper refuses other extensions, caps message sizes, and
  times out; Stepwise answers six kinds of message (`hello`, `take-ticket`, `open-case`, `saved`,
  `ado-case`, `status`) and checks every one like a paste: shapes, file names, IDs, and HTML rebuilt
  keeping only text and basic formatting.
- Tickets are 64-bit random, work once, expire after 10 minutes, and are removed from the address
  as soon as the extension reads them. The case comes from Stepwise, never from the address.

## Files

| File | What it is |
| --- | --- |
| `manifest.json` | Manifest V3 with a fixed key; asks for the two ADO sites, `scripting`, `nativeMessaging` and `storage` (IDs held while Stepwise is closed) |
| `background.js` | Passes messages to Stepwise and turns the browser's errors into reasons; adds the extension to ADO tabs open at install; marks the icon |
| `content.js` | Everything on ADO's pages: the button and panel, tickets and auto-fill, filling and updating the form, reading it, the ID after Save, and the copy-and-paste fallback |
| `payload.js` | The case, receipt and ADO-case formats and their checks (no DOM, so `test.js` can run it) |
| `popup.html`, `popup.js` | The toolbar popup: connection status, what this page can do, Reload |

## What's been checked (Nov 2026, dev.azure.com, macOS)

- In Edge: Connect, Check the connection, Send to ADO filling a new Test Case by itself, the ID
  back after Save, the update review opening by itself, the popup's actions, and Get a case from ADO.
- Playing the browser against the running app: every message type answers correctly; unknown
  tickets, types and versions are refused; another extension's ID is refused by the helper.
- On live ADO: the ticket survives ADO's new-Test-Case and work item pages and can be removed without
  ADO noticing; fill, save (the page moves to `/_workitems/edit/<id>` without reloading), and
  update (rewrite, empty, add and delete steps through the grid's own commands).

On Windows, CI runs the built app with the extension in Edge and Chrome (`test-windows.mjs`):
Connect and Disconnect, messages both ways, Open Stepwise, what the helper refuses, and that another
Windows account can't open the pipe or read its name. It doesn't open ADO.

Not checked yet: ADO's pages in Chrome or on Windows (only Edge on macOS so far), Linux, a work item opened as a dialog from a board, and shared steps and read-only forms
(both are refused, but spotting shared-step rows is a guess).

## Not done

- Arc, Brave, Vivaldi, Firefox, Safari.
- Tags, area, priority and assigned to on **updates** (new cases get them from the page address).
- "Changed in both places" warnings; shared steps as Stepwise blocks; parameters and attachments.
- Store packaging (the store will give the extension its permanent ID, which Connect must then also
  allow). Links to requirements, the one place ADO's API would be a clear win.
