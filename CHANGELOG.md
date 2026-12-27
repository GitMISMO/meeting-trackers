# Changelog

- 2026-12-27: Help brought up to date (Map Check, CN-732): agendas refresh weekly, the website schedule also republishes when Workgroup Leadership changes, and Behind the Scenes lists the MyMISMO Summit Attendance, Page Errors and Storage Watch jobs.
- 2026-12-16: Add Someone to This Meeting: a person with the same name at a different company can be added as new, and the Company box clears after each add.
- 2026-12-12: Automatic accessibility scan in the browser checks, and page errors sent quietly to the health report (CN-498). Small text and a few labels are slightly darker for easier reading.
- 2026-12-12: Summit attendance from MyMISMO (CN-468). The page reads the sent lists (doc feeds/mymismo-summit) when it opens and logs each as that workgroup's summit attendance on the session's day, shown on the Summits page with who sent it and when. TrackPod uploads work as before and win for the same group and day. Help updated.
- 2026-12-07: If the save service doesn't answer while Meeting Trackers opens, it tries again (three times over about 15 seconds) and then says plainly it couldn't reach it, with a Try Again button. It no longer shows the one-time "The Imported History Is Not Loaded Yet" screen, which only appears now when the history is truly missing (Erin, Dec 7, 2026).
- 2026-12-06: Storage watch (CN-285). Every file the page reads through the save relay is measured; one over 700 KB (70% of the relay's 1 MB limit) shows as a Warning on System Health (Help → When It Stops, only for Jonna), never as a pop-up. Nothing else about the page changed.
- 2026-12-06: Page safety list and publish only after the checks pass (CN-233, To Rock Solid tracker-csp and
  tracker-gate). The page now carries a Content-Security-Policy naming the only places it may load from (this site,
  Google Fonts) and send data to (this site and the save relay), with every inline script named by its hash.
  `tools/check.mjs` fails if it is missing or blocks anything; the Checks and Publish workflow puts the page live only
  when every check passes. Nothing about how the page looks, what it shows or what it sends changed.
