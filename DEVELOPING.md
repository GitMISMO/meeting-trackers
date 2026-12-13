# Developing Meeting Trackers

The page is `index.html` (one file, no build step) plus `vendor/xlsx.min.js`. The attendance data is in the private
`GitMISMO/meeting-trackers-data`; nothing here may identify a member (see README).

## Going Live

1. Make the change on a branch or straight on `main` (with Jonna's OK; README rule 7 of GitMISMO/mismo-connections).
2. If you changed any inline `<script>` block in `index.html`, run `node tools/check.mjs --hashes` (it updates the
   script hashes in the page safety list).
3. Run the checks: `node tools/check.mjs`.
4. Push to `main`. **Checks and Publish** (`.github/workflows/checks.yml`) runs the same checks and publishes to
   resources.mismo.org/meeting-trackers/ only if every one passes. A red run means nothing went live; its log names
   the check that failed. GitHub Pages' source must stay **GitHub Actions** (Settings → Pages); if it is ever set
   back to "Deploy from a branch", the workflow warns and GitHub publishes every push without the checks.
5. Roll back by reverting the commit on `main`; the workflow republishes the earlier page.

Publish Schedule (in meeting-trackers-data) pushes `schedule.json`, `leadership.json`, `mismo-meetings.ics` and
`calendars/` here; those pushes go through the same checks before they are live.

## The Checks (`tools/check.mjs`)

```
npm install --no-save --no-package-lock playwright@1.48.2 axe-core@4.10.2 && npx playwright install chromium
node tools/check.mjs            # everything
node tools/check.mjs --static   # without the browser
```

1. **Page safety list** (Content-Security-Policy, CN-233): there, straight after `<meta charset>`, with no wildcard,
   no `'unsafe-eval'`, no `'unsafe-inline'` for code, `object-src`/`frame-src`/`form-action` `'none'`, and every
   inline script block named by its sha256 hash (and no left-over hashes).
2. Every outside place the page uses is on the list (the save relay in `connect-src`, Google Fonts), and the list
   names nothing else.
3. Every inline script block is valid JavaScript; the published JSON files are valid; `.nojekyll` is there.
4. No key, token or password in any file.
5. A headless browser opens the page on made-up records through a stand-in relay that never saves: it loads, every
   menu page shows with no error, the list blocks nothing the page uses, and it does block sending to an outside
   address, loading code from one, and an injected inline script.
6. **Accessibility scan** (CN-498, tracker-a11y): axe-core (WCAG 2 A and AA) scans each menu page in that browser; any
   problem (labels, contrast, keyboard use) fails the run and the log names the page, the rule and the element.

**Page errors** (CN-498, tracker-errs): the page queues script errors on people's screens (`window.__mtErrs`) and saves
them quietly to `pageerrs/all` (meeting-trackers-data `data/pageerrs.json`); the Page Errors Health Report workflow
there writes `data/health-report.json` for the Failure Watcher. Nothing is shown on screen.

**Adding a new outside place** (a new CDN, a new address the page sends to): add it to the matching list in the
`<meta http-equiv="Content-Security-Policy">` and to the `known` list in check 2, with Jonna's OK.

The data repository's browser tools (`tools/reading-copy.mjs` and the tests that use it) open the page with the
list switched off inside their own headless browser (`bypassCSP`), because Playwright's `waitForFunction` uses eval;
the list itself is checked here.
