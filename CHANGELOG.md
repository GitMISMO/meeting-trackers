# Changelog

- 2026-12-06: Page safety list and publish only after the checks pass (CN-233, To Rock Solid tracker-csp and
  tracker-gate). The page now carries a Content-Security-Policy naming the only places it may load from (this site,
  Google Fonts) and send data to (this site and the save relay), with every inline script named by its hash.
  `tools/check.mjs` fails if it is missing or blocks anything; the Checks and Publish workflow puts the page live only
  when every check passes. Nothing about how the page looks, what it shows or what it sends changed.
