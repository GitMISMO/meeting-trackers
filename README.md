# MISMO Meeting Trackers

Attendance across every MISMO workgroup meeting and summit session — logging, drill-downs by
group, person and company, and the figures that feed the Member 360 Activity Snapshot.

Hosted the same way as the Sponsorship Prospectus and Summit HQ: GitHub Pages on
`resources.mismo.org`.

## What Is in Here

| File | What it is |
|---|---|
| `index.html` | The whole application, plus the block at the top that connects it to the save relay. No build step, nothing to install. |
| `vendor/xlsx.min.js` | SheetJS, used only to read TrackPod summit exports in the browser. |
| `.nojekyll` | Stops GitHub Pages running Jekyll over the files. Required. |
| `tools/check.mjs`, `.github/workflows/checks.yml` | The checks, and the workflow that publishes only when they pass (see `DEVELOPING.md`). |
| `DEVELOPING.md`, `CHANGELOG.md` | How to change and publish the page; one line per change people would notice. |

**This repository holds no attendance data.** The imported history — 48,338 records naming 2,300
people and the companies they come from — is member information, so it lives in the private
`meeting-trackers-data` repository and reaches the page through the relay only after sign-in.
That is the same rule Summit HQ follows: nothing in the public page repository identifies a member.

The history is loaded once, by whoever sets this up, from the `baseline.json` supplied with the
tool. Until it is, anyone opening the page sees a one-time screen offering to load it; afterwards
nobody sees that screen again.

## How It Saves

It uses **MISMO's save relay**, the same one as Summit HQ — and the same way. The page itself was
built inside Claude, where it reached its data through `window.claude.use('db' | 'user')`. The
block at the top of `index.html` rebuilds that door on top of the relay, so not a line of the tool
had to change.

- **Relay:** the shared Lambda URL, project key **`meeting-trackers`**
- **Data:** the private repository **`GitMISMO/meeting-trackers-data`**
- **Sign-in:** the shared resources.mismo.org sign-in (`/assets/session.js`), gated on
  `requireAccess('meeting-trackers')`

### Setup (Done)

The relay knows this tool: the private repository `GitMISMO/meeting-trackers-data` exists, the project key
`meeting-trackers` points at it, and People & Access gives facilitators Edit, staff View and administrators
everything. The relay has been run by Jonna since Dec 2, 2026 (Perry before). If it ever answers
`UNKNOWN_PROJECT`, the page says saving is not set up and puts it on System Health.

### How Documents Are Filed

The relay has no "list a folder" route, so, exactly as in Summit HQ, related documents share one
file and the ones that grow without end get a file each.

| Relay file | Holds |
|---|---|
| `people`, `companies`, `groups`, `summits`, `aliases`, `sched` | one file per collection — these are a handful of bucket documents each and stay small |
| `m-<group>-<year>` | `meetings/<groupKey>__<year>` — one file per group-year, because meetings never stop accumulating |
| `own-index` | the list of those meeting files, so the collection can be read back |

A shared file is `{docs:{"<collection>/<id>": {...}}}`; a file of its own is `{doc:{...}}`.

Each meeting document is `{ "items": { "YYYY-MM-DD": {...} }, "updated": "<ISO date>" }`, so a
year of one workgroup is a few kilobytes — far inside the relay's 1 MB-a-save limit.

### Saving, Clashes and Catching Up

- Every save sends the version (`sha`) it last read. If someone else saved in between the relay
  answers **409**; the change is re-applied on top of theirs and sent again. Two facilitators
  logging different meetings never overwrite each other.
- Saves made within a moment of each other go out as one commit, and commits go out one at a time.
- The relay has no push, so loaded files are re-read (CN-117, Nov 29, 2026; before, every file
  every 30 seconds): **busy files** — `own-index`, `people`, `sched` and this year's (and later)
  meeting files — every 2 minutes, every 3 after ten idle minutes; **everything else** (earlier
  years, `groups`, `companies` and the other lists) every 15 minutes; `baseline` never. Nothing is
  read while the tab is hidden; when it shows again, whatever came due is read once. Someone else's
  work appears without a reload. Leadership HQ's roster is read on opening and every 30 minutes,
  never in a hidden tab.
- **GitHub's hourly limit** (CN-014 / CN-117): every app on the relay shares one GitHub account and
  its 5,000 calls an hour. An answer of HTTP 429, the code `RATE_LIMITED`, or a message containing
  "rate limit exceeded" pauses every relay call from the page for 5 minutes, or until the reset time
  the answer gives (`resetAt`, `reset`, `retryAfter`, or the `Retry-After` / `X-RateLimit-Reset`
  headers). A save that hits it is kept (never taken back), the page says quietly that it will save
  shortly, and it goes out when the pause ends. Checked by `test/rate-limit.mjs` in
  meeting-trackers-data.
- **Unreachable relay:** the change stays queued, the person is told it has not saved yet, and it
  goes out when the connection is back.
- **Misconfigured relay** (`TOKEN`, `GITHUB`, `UNKNOWN_PROJECT`): reported at once rather than
  retried forever, because retrying will not fix it.
- **Expired sign-in:** the save waits, the person is asked to sign in again, nothing is lost.
- **No pop-ups about problems in the background** (CN-120, Nov 30, 2026). A person only ever hears
  about their own save, in a calm line that never names the relay, GitHub, a flow, a job or a feed.
  Everything else goes on **System Health** as a Problem or Warning line (what is wrong, since when,
  what fixes it): GitHub's hourly limit, a background re-read that failed, Leadership HQ's roster
  that could not be read or copied in (that sync's own saves never toast or ask a question), and a
  relay that is not set up right, and any saved file over 700 KB, 70% of the relay's 1 MB limit (CN-285; the
  daily Storage Watch job in meeting-trackers-data fails on it too). There is no System Health page yet, so it shows only to Jonna (her
  signed-in email), as one quiet line at the top of Help → When It Stops; no nav badge. It lists what
  that open tab has seen. Checked by `test/background-problems.mjs` in meeting-trackers-data.

### Who Logged It

The audit trail — who saved a meeting and who first recorded it — comes from the signed-in person's
name via `ResourcesSession.current()`. No extra relay route is needed.

## Deploying

Push to `main`; the **Checks and Publish** workflow (`.github/workflows/checks.yml`) runs `tools/check.mjs` and puts
the page live only if every check passes (CN-233, Dec 6, 2026). GitHub Pages' source is **GitHub Actions**, so a
change that fails a check never reaches resources.mismo.org. The same goes for the schedule and calendar files the
Publish Schedule workflow in meeting-trackers-data pushes here. To roll back, revert the commit on `main`.

The page carries a **page safety list** (Content-Security-Policy) straight after `<meta charset>`: the only places it
may load code, styles and fonts from (this site and Google Fonts) and send data to (this site and the save relay).
Each inline script block is named by its hash, so after changing one run `node tools/check.mjs --hashes`.
See `DEVELOPING.md`.

## Refreshing the Baseline

`baseline.json` is generated from the fifteen tracker workbooks and only needs regenerating if
those are reimported from scratch — day-to-day logging never touches it. To replace it, delete the
`baseline` document from `meeting-trackers-data` and the one-time load screen comes back.

The Joseph Lamothe to Kathryn Williams handover is baked into the current file, so a regeneration
from the original Zoom workbook would reintroduce him unless that workbook is corrected first.

## Known Data Gaps

- 71 people have no company on file, which puts **147 attendance records outside every company
  total**. The Companies list says so on screen. Giving those people a company is the highest-value
  cleanup available.
- 4 companies have no category.
- One active workgroup (Private Label RMBS Valuation DWG) has no cadence set.

All three are listed under **Data Health** on the Stats page.

<!-- Republished Nov 5, 2026 after a stalled GitHub Pages deploy. -->
