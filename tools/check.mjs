#!/usr/bin/env node
/* Meeting Trackers' checks: run before anything goes live (CN-233, Dec 6, 2026; To Rock Solid tracker-csp and
   tracker-gate). .github/workflows/checks.yml runs them on every change and publishes the page only when every
   one passes. They use made-up records only: nothing here reads the private data repository or the real relay.

     node tools/check.mjs            all the checks (needs Playwright: see DEVELOPING.md)
     node tools/check.mjs --static   only the checks that need no browser
     node tools/check.mjs --hashes   after changing a <script> block in index.html: rewrite the script hashes in
                                     the page safety list to match, then run the checks

   What it checks:
     1. The page safety list (Content-Security-Policy) is there, straight after <meta charset> (a policy only
        covers what comes after it), and is tight: no wildcard or "any https" source, no 'unsafe-eval', no
        'unsafe-inline' for code (each inline <script> block is named by its hash instead, so a script slipped
        into the page can't run), object-src 'none', base-uri, form-action and frame-src set.
     2. Every place the page sends data to (the save relay) is in connect-src, and every outside file it loads
        (code, styles, fonts) is in the matching list.
     3. Every inline script block is valid JavaScript, and the published JSON files (schedule.json,
        leadership.json, agendas.json, calendars/feeds.json) are valid JSON.
     4. No key, token or password in any file in the repository.
     5. In a headless browser on made-up records, through a stand-in relay that never saves: the page opens,
        every menu page shows with no error, the safety list blocks nothing the page uses, and it does block
        sending to an outside address, loading code from one, and an injected inline script. */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PAGE = path.join(ROOT, 'index.html');
const ORIGIN = 'https://resources.mismo.org';
const args = process.argv.slice(2);

let passed = 0, failed = 0;
const check = (name, ok, why) => {
  if (ok) { passed++; console.log('  ✓ ' + name); }
  else { failed++; console.log('  ✗ ' + name + '\n      ' + (why || '')); }
};

const CSP_RE = /<meta http-equiv="Content-Security-Policy" content="([^"]+)">/;
/* every inline <script> block, as the browser sees it: HTML comments outside scripts are skipped */
function inlineScripts(html) {
  const out = [], re = /<!--|<script(\s[^>]*)?>/gi;
  let m;
  while ((m = re.exec(html))) {
    if (m[0] === '<!--') { const e = html.indexOf('-->', re.lastIndex); re.lastIndex = e < 0 ? html.length : e + 3; continue; }
    const end = html.toLowerCase().indexOf('</script', re.lastIndex);
    const code = html.slice(re.lastIndex, end < 0 ? html.length : end);
    if (!/\ssrc=/i.test(m[1] || '')) out.push({ code, line: html.slice(0, m.index).split('\n').length });
    re.lastIndex = end < 0 ? html.length : end;
  }
  return out;
}
const hashOf = code => "'sha256-" + crypto.createHash('sha256').update(code, 'utf8').digest('base64') + "'";
function parsePolicy(s) {
  const d = {};
  s.split(';').map(x => x.trim()).filter(Boolean).forEach(x => { const p = x.split(/\s+/); d[p[0]] = p.slice(1); });
  return d;
}

/* --hashes: put the current inline script hashes into script-src (everything else in the list stays) */
if (args.includes('--hashes')) {
  let html = fs.readFileSync(PAGE, 'utf8');
  const m = CSP_RE.exec(html);
  if (!m) { console.log('index.html has no page safety list to update.'); process.exit(1); }
  const d = parsePolicy(m[1]);
  d['script-src'] = (d['script-src'] || ["'self'"]).filter(s => !/^'sha(256|384|512)-/.test(s))
    .concat([...new Set(inlineScripts(html).map(s => hashOf(s.code)))]);
  const policy = Object.entries(d).map(([k, v]) => [k, ...v].join(' ')).join('; ');
  html = html.replace(CSP_RE, '<meta http-equiv="Content-Security-Policy" content="' + policy + '">');
  fs.writeFileSync(PAGE, html);
  console.log('Updated the script hashes in the page safety list (' + d['script-src'].length + ' sources).');
}

const html = fs.readFileSync(PAGE, 'utf8');
const scripts = inlineScripts(html);

console.log('\n1. The page safety list (Content-Security-Policy)');
const m = CSP_RE.exec(html);
const P = m ? parsePolicy(m[1]) : {};
check('index.html has a page safety list', !!m,
  'put the <meta http-equiv="Content-Security-Policy"> back straight after <meta charset> (see DEVELOPING.md)');
if (m) {
  const before = html.slice(0, m.index).replace(/<!--[\s\S]*?-->/g, '');
  check('it comes straight after <meta charset>, before any script, style or link',
    /<meta charset="utf-8">\s*$/i.test(before) && !/<script|<style|<link/i.test(before),
    'move it up: a policy only covers what comes after it');
  const need = ['default-src', 'script-src', 'style-src', 'font-src', 'img-src', 'connect-src', 'object-src',
    'frame-src', 'base-uri', 'form-action'];
  const missing = need.filter(k => !P[k]);
  check('it sets every list it needs (' + need.join(', ') + ')', !missing.length, 'missing: ' + missing.join(', '));
  const loose = Object.entries(P).filter(([k, v]) => v.some(s => s === '*' || /^https?:$/.test(s) || /^https?:\/\/\*/.test(s) || s.includes('*')));
  check('no list lets the page reach anywhere (no *, no bare https:)', !loose.length, 'too wide: ' + loose.map(e => e[0]).join(', '));
  const evals = Object.entries(P).filter(([k, v]) => v.includes("'unsafe-eval'"));
  check("nothing allows 'unsafe-eval'", !evals.length, 'in: ' + evals.map(e => e[0]).join(', '));
  check("code: no 'unsafe-inline'; each inline script is named by its hash instead",
    P['script-src'] && !P['script-src'].includes("'unsafe-inline'") && !P['script-src'].includes('data:'),
    "script-src must not have 'unsafe-inline' or data:");
  check("object-src is 'none'", (P['object-src'] || []).join(' ') === "'none'");
  check("frame-src is 'none' and form-action is 'none'",
    (P['frame-src'] || []).join(' ') === "'none'" && (P['form-action'] || []).join(' ') === "'none'");
  const named = new Set((P['script-src'] || []).filter(s => /^'sha256-/.test(s)));
  const unnamed = scripts.filter(s => !named.has(hashOf(s.code)));
  check('every inline script block in index.html is named in script-src (' + scripts.length + ' blocks)', !unnamed.length,
    'the script block(s) starting on line ' + unnamed.map(s => s.line).join(', ') + ' changed or are new, so the browser ' +
    'would refuse to run them. If you made that change, run: node tools/check.mjs --hashes');
  const live = new Set(scripts.map(s => hashOf(s.code)));
  const stale = [...named].filter(h => !live.has(h));
  check('script-src names no script that is no longer in the page', !stale.length,
    stale.length + ' old hash(es) left over: run node tools/check.mjs --hashes');
}

console.log('\n2. Every outside place the page uses is on the list, and only those');
const has = (k, src) => (P[k] || []).includes(src) || ((P[k] || []).includes("'self'") && src === ORIGIN);
const relays = [...new Set([...html.matchAll(/https:\/\/[a-z0-9]+\.lambda-url\.[a-z0-9-]+\.on\.aws/g)].map(x => x[0]))];
check('the page names the save relay', relays.length === 1, 'found ' + relays.length + ' relay addresses');
relays.forEach(r => check('connect-src names the save relay (' + r.replace(/^https:\/\/(.{6}).*/, '$1…') + ')', has('connect-src', r)));
const ext = (re) => [...html.matchAll(re)].map(x => new URL(x[1], ORIGIN + '/meeting-trackers/').origin);
const scriptHosts = [...new Set(ext(/<script[^>]*\ssrc="([^"]+)"/gi))];
scriptHosts.forEach(o => check('script-src allows ' + o, has('script-src', o) || (o === ORIGIN && (P['script-src'] || []).includes("'self'"))));
const styleHosts = [...new Set(ext(/<link[^>]*rel="stylesheet"[^>]*href="([^"]+)"/gi))];
styleHosts.forEach(o => check('style-src allows ' + o, has('style-src', o)));
if (styleHosts.includes('https://fonts.googleapis.com')) check('font-src allows https://fonts.gstatic.com', has('font-src', 'https://fonts.gstatic.com'));
const outside = Object.entries(P).flatMap(([k, v]) => v.filter(s => /^https:\/\//.test(s)).map(s => k + ' ' + s));
const known = new Set([...relays.map(r => 'connect-src ' + r), 'style-src https://fonts.googleapis.com', 'font-src https://fonts.gstatic.com']);
const extra = outside.filter(s => !known.has(s));
check('the list names no outside place the page does not use', !extra.length, 'not used by the page: ' + extra.join(', '));

console.log('\n3. The code and the published files are valid');
const bad = [];
scripts.forEach(s => { try { new vm.Script(s.code, { filename: 'index.html:' + s.line }); } catch (e) { bad.push('line ' + s.line + ': ' + e.message); } });
check('every inline script block is valid JavaScript', !bad.length, bad.join('; '));
for (const f of ['schedule.json', 'leadership.json', 'agendas.json', 'calendars/feeds.json']) {
  const p = path.join(ROOT, f);
  if (!fs.existsSync(p)) continue;
  let ok = true, why = '';
  try { JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { ok = false; why = e.message; }
  check(f + ' is valid JSON', ok, why);
}
check('.nojekyll is there (GitHub Pages needs it)', fs.existsSync(path.join(ROOT, '.nojekyll')));

console.log('\n4. No keys, tokens or passwords');
let files = [];
try { files = execFileSync('git', ['ls-files'], { cwd: ROOT, encoding: 'utf8' }).split('\n').filter(Boolean); }
catch (e) { files = ['index.html']; }
const SECRET = [/gh[pousr]_[A-Za-z0-9]{30,}/, /github_pat_[A-Za-z0-9_]{40,}/, /AKIA[0-9A-Z]{16}/, /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /xox[abpr]-[A-Za-z0-9-]{10,}/, /sk-[A-Za-z0-9]{32,}/, /["']?(password|passwd|client_secret|api_key|apikey)["']?\s*[:=]\s*["'][^"'\s]{8,}["']/i];
const leaks = [];
for (const f of files) {
  const p = path.join(ROOT, f);
  if (!fs.existsSync(p) || fs.statSync(p).size > 5e6) continue;
  const t = fs.readFileSync(p, 'utf8');
  SECRET.forEach(re => { if (re.test(t)) leaks.push(f); });
}
check('no file holds a key, token or password (' + files.length + ' files)', !leaks.length, 'look at: ' + [...new Set(leaks)].join(', '));

if (!args.includes('--static')) await browserChecks();

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);

/* ---------------------------------------------------------------------------------------------------- */
async function browserChecks() {
  console.log('\n5. In a browser, on made-up records (nothing is saved, nothing leaves this computer)');
  let pw;
  try { pw = await import('playwright'); }
  catch (e) {
    try { pw = createRequire(path.join(ROOT, 'package.json'))('playwright'); }
    catch (e2) { check('Playwright is installed', false, 'npm install --no-save playwright@1.48.2 && npx playwright install chromium'); return; }
  }
  /* made-up records only: one company, two people, one workgroup, two meetings */
  const BASE = { v: 1, cats: ['Lender', 'Unknown'], companies: [['Example Lending Co', 0], ['Sample Title LLC', 1]],
    people: [['Pat Example', 0, ''], ['Sam Sample', 1, 'Chair']],
    groups: [['Example Data COP', 'Community of Practice', false, 'Test Facilitator', '2026-01-08', '2026-11-12']],
    summits: [], sched: {}, meetings: [[0, '2026-10-08', -1, ''], [0, '2026-11-12', -1, '']], att: [[0, 1], [1]] };
  const SESSION_STUB = `window.ResourcesSession = {
    token: function () { return 'practice'; },
    current: function () { return { name: 'Practice Person', email: 'practice@example.com' }; },
    role: function () { return 'edit'; },
    requireAccess: function () { return Promise.resolve(); },
    signIn: function () { return Promise.resolve(); },
    onChange: function () {}, mount: function () {}
  };`;
  const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.ics': 'text/calendar' };
  const cors = { 'Access-Control-Allow-Origin': ORIGIN, 'Access-Control-Allow-Credentials': 'true',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'GET, PUT, DELETE, OPTIONS' };
  const json = (status, body) => ({ status, headers: Object.assign({ 'Content-Type': 'application/json' }, cors), body: JSON.stringify(body) });

  const browser = await pw.chromium.launch(process.env.MT_CHROME ? { executablePath: process.env.MT_CHROME } : {});
  try {
    const ctx = await browser.newContext({ timezoneId: 'America/New_York', viewport: { width: 1400, height: 1000 } });
    await ctx.addInitScript(() => {
      window.__cspBlocked = [];
      document.addEventListener('securitypolicyviolation', e =>
        window.__cspBlocked.push(e.effectiveDirective + ' ' + (e.blockedURI || 'inline') + ' (' + String(e.sourceFile || '').replace(/^.*\//, '') + ':' + e.lineNumber + ')'));
    });
    const writes = [], errors = [];
    await ctx.route('**/*', async route => {
      const req = route.request(), u = new URL(req.url()), method = req.method();
      if (/\.lambda-url\.[a-z0-9-]+\.on\.aws$/.test(u.hostname)) {          /* the stand-in relay */
        if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: cors, body: '' });
        if (method !== 'GET') { writes.push(method + ' ' + u.pathname); return route.fulfill(json(403, { error: 'REJECTED', message: 'The checks never save.' })); }
        if (u.pathname.endsWith('/me')) return route.fulfill(json(200, { name: 'Practice Person', canWrite: false }));
        if (u.pathname === '/meeting-trackers/data/baseline') return route.fulfill(json(200, { data: { doc: BASE }, sha: 'practice' }));
        if (/\/data\/[a-z0-9-]+$/i.test(u.pathname)) return route.fulfill(json(200, { data: null, sha: null }));
        return route.fulfill(json(404, { error: 'NOT_FOUND' }));
      }
      if (u.origin === ORIGIN) {
        if (u.pathname === '/assets/session.js') return route.fulfill({ status: 200, contentType: 'text/javascript', body: SESSION_STUB });
        if (u.pathname.startsWith('/meeting-trackers/')) {
          const f = path.resolve(ROOT, decodeURIComponent(u.pathname.slice('/meeting-trackers/'.length)) || 'index.html');
          if (f.startsWith(ROOT + path.sep) && fs.existsSync(f) && fs.statSync(f).isFile())
            return route.fulfill({ status: 200, contentType: TYPES[path.extname(f)] || 'application/octet-stream', body: fs.readFileSync(f) });
          return route.fulfill({ status: 404, body: '' });
        }
      }
      return route.abort();      /* fonts, back.js and anything outside: never fetched */
    });
    const page = await ctx.newPage();
    page.on('pageerror', e => errors.push(String(e && e.message || e)));
    page.on('dialog', d => d.dismiss().catch(() => {}));
    const blocked = () => page.evaluate(() => window.__cspBlocked.slice());

    await page.goto(ORIGIN + '/meeting-trackers/');
    let ready = true;
    /* polled with evaluate: Playwright's waitForFunction uses eval, which the safety list rightly refuses */
    for (let t = Date.now(); ; await page.waitForTimeout(250)) {
      if (await page.evaluate(() => typeof M !== 'undefined' && M.dbReady === true).catch(() => false)) break;
      if (Date.now() - t > 60000) { ready = false; break; }
    }
    check('the page opens and loads the made-up records', ready, errors.join(' | ') || 'it never finished loading');
    const names = await page.evaluate(() => [...document.querySelectorAll('.hq nav button[data-hq]')].map(b => b.dataset.hq));
    check('the left menu is there', names.length >= 3, 'found ' + names.length + ' menu pages');
    for (const n of names) {
      await page.click(`.hq nav button[data-hq="${n}"]`).catch(() => {});
      await page.waitForTimeout(400);
    }
    const used = await blocked();
    check('on every menu page (' + names.join(', ') + '), the list blocks nothing the page uses', !used.length, 'blocked: ' + used.join(', '));
    check('no page errors', !errors.length, errors.join(' | '));
    check('nothing was saved', !writes.length, writes.join(', '));

    /* accessibility scan (To Rock Solid tracker-a11y, CN-498): axe-core runs on each menu page; any violation fails.
       Run after the safety-list check above, because axe reads the page's style sheets. Injected through the
       browser's debugging channel (page.evaluate), which the safety list does not govern. */
    let axeSrc = null;
    try { axeSrc = createRequire(path.join(ROOT, 'package.json'))('axe-core').source; } catch (e) {}
    check('the accessibility scanner (axe-core) is installed', !!axeSrc, 'npm install --no-save --no-package-lock axe-core@4.10.2');
    if (axeSrc) {
      await page.evaluate(axeSrc);
      const a11y = [];
      for (const n of names) {
        await page.click(`.hq nav button[data-hq="${n}"]`).catch(() => {});
        await page.waitForTimeout(400);
        const r = await page.evaluate(() => axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa'] } })
          .then(x => x.violations.map(v => v.id + ' (' + v.nodes.length + '): ' + v.nodes.slice(0, 3).map(o => o.target.join(' ') + ' ' + ((o.any[0] || {}).message || '')).join(' ; '))))
          .catch(e => ['scan failed: ' + e.message]);
        if (r.length) a11y.push(n + ': ' + r.join(' | '));
      }
      check('no accessibility problems on any menu page (labels, contrast, keyboard use)', !a11y.length, a11y.join('\n      '));
    }

    await page.evaluate(() => { window.__cspBlocked.length = 0; window.__injected = false; });
    await page.evaluate(() => fetch('https://not-allowed.example.com/leak', { method: 'POST', body: '{}' }).catch(() => 0));
    await page.evaluate(() => { const s = document.createElement('script'); s.src = 'https://not-allowed.example.com/x.js'; document.head.appendChild(s); });
    await page.evaluate(() => { const d = document.createElement('div'); d.innerHTML = '<img src="x" onerror="window.__injected=true">'; document.body.appendChild(d); });
    await page.evaluate(() => { const s = document.createElement('script'); s.textContent = 'window.__injected=true'; document.body.appendChild(s); });
    await page.waitForTimeout(800);
    const out = await blocked();
    check('sending data to an outside address is blocked', out.some(v => /^connect-src .*not-allowed/.test(v)), 'saw: ' + out.join(', '));
    check('loading code from an outside address is blocked', out.some(v => /^script-src\S* .*not-allowed/.test(v)), 'saw: ' + out.join(', '));
    check('a script slipped into the page does not run', !(await page.evaluate(() => window.__injected)), 'it ran: the list is not in force');
  } finally {
    await browser.close();
  }
}
