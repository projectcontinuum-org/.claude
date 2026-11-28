// Throwaway driver for the native-embedded-editor spike. Needs the probe contribution built into the workbench on :3005.
// Usage: SCEN=embedded node drive.mjs   (SCEN: comma list of embedded | hidden | managed | workspace)
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const ROOT = path.resolve(import.meta.dirname, '../../../..');
const puppeteer = createRequire(import.meta.url)(path.join(ROOT, '.factory/tools/node_modules/puppeteer'));
const S = path.join(ROOT, '.claude/.scratch-native-spike');
const SHOTS = path.join(ROOT, '.claude/.screenshots/CONTNM-180-native-editor-spike');
const URL_ = process.env.URL || 'http://127.0.0.1:3005';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const T0 = Date.now();
const log = (...a) => console.log(`[${((Date.now() - T0) / 1000).toFixed(1)}s]`, ...a);

const DECL = `package ctx
/** The flow object of a script. */
interface ScriptFlowVariables {
    /** Returns the current value of flow variable [name], or null when it is not set. */
    fun get(name: String): Any?
    /** Sets or updates flow variable [name] for downstream nodes. */
    fun set(name: String, value: Any?)
    /** All flow variables visible to the script. */
    fun all(): Map<String, Any>
}
`;
const HEADER = 'package ctx\nfun script(row: Map<String, Any>, flow: ScriptFlowVariables): Any? = run {\n';
const BODY = 'val x: Int = flow.all()\nflow.';
const FOOTER = '\n}\n';
const SCRIPT = HEADER + BODY + FOOTER;

const javaRss = () => {
  try {
    return execSync(`ps -eo pid,rss,args | grep -E "[k]otlin-language-server|[o]rg.javacs|[K]otlinLanguageServer" | awk '{print $1":"int($2/1024)"MB"}'`).toString().trim().split('\n').filter(Boolean);
  } catch { return []; }
};

async function open(name) {
  const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox'], defaultViewport: { width: 1500, height: 900 } });
  const page = await browser.newPage();
  page.on('pageerror', e => log('pageerror', e.message.slice(0, 200)));
  await page.goto(URL_, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.theia-app-shell, #theia-app-shell', { timeout: 90000 });
  await page.waitForFunction('window.__probe', { timeout: 30000 });
  await sleep(+(process.env.BOOT_WAIT || 3000));
  const shot = async n => { const f = path.join(SHOTS, `native-${name}-${n}.png`); await page.screenshot({ path: f }); log('shot', path.basename(f)); };
  return { browser, page, shot };
}

const folder = key => path.join(S, 'tmpscripts', `${key}-${Date.now().toString(36)}`);
const uriOf = p => 'file://' + p;

async function setup(page, dir, scriptText = SCRIPT) {
  await page.evaluate(async (d, decl, sc) => {
    await window.__probe.write(d + '/ScriptFlowVariables.kt', decl);
    await window.__probe.write(d + '/Script.kt', sc);
  }, uriOf(dir), DECL, scriptText);
}

async function embed(page, dir, hide = true) {
  const uri = uriOf(path.join(dir, 'Script.kt'));
  await page.evaluate(async (uri, hide) => {
    const host = document.createElement('div');
    host.id = 'spike-host';
    host.style.cssText = 'position:fixed;left:200px;top:150px;width:900px;height:260px;z-index:100000;background:#1e1e1e;border:2px solid #0a0';
    document.body.appendChild(host);
    await window.__probe.embed(uri, host, {}, hide ? [1, 2] : undefined);
  }, uri, hide);
  return uri;
}

const state = (page, uri) => page.evaluate(u => ({
  theia: window.__probe.theiaMarkers(u), monaco: window.__probe.monacoMarkers(u),
  models: window.__probe.modelUris(), managed: window.__probe.managedUris(), roots: window.__probe.roots()
}), uri);

async function waitDiagnostics(page, uri, ms = 90000) {
  const t = Date.now();
  while (Date.now() - t < ms) {
    const s = await state(page, uri);
    if (s.theia.length || s.monaco.length) return { ms: Date.now() - t, state: s };
    await sleep(250);
  }
  return { ms: null, state: await state(page, uri) };
}

async function complete(page, uri) {
  await page.evaluate(u => {
    const c = window.__probe.control(u); const m = c.getModel(); const last = m.getLineCount();
    let line = last; while (line > 0 && !m.getLineContent(line).trim().endsWith('flow.')) line--;
    c.focus(); c.setPosition({ lineNumber: line, column: m.getLineMaxColumn(line) });
  }, uri);
  for (let i = 0; i < 6; i++) {
    await page.evaluate(u => window.__probe.control(u).trigger('spike', 'editor.action.triggerSuggest', {}), uri);
    await sleep(2500);
    const items = await page.evaluate(() => [...document.querySelectorAll('.suggest-widget .monaco-list-row')].map(e => e.textContent.trim().slice(0, 40)));
    if (items.some(t => /\bget\b|\bset\b|\ball\b/.test(t))) return { attempt: i + 1, items: items.slice(0, 12) };
    await page.keyboard.press('Escape');
  }
  return { attempt: null, items: await page.evaluate(() => [...document.querySelectorAll('.suggest-widget .monaco-list-row')].map(e => e.textContent.trim().slice(0, 40))) };
}

async function hover(page, uri) {
  await page.evaluate(u => {
    const c = window.__probe.control(u); const m = c.getModel();
    for (let l = 1; l <= m.getLineCount(); l++) { const i = m.getLineContent(l).indexOf('flow.all'); if (i >= 0) { c.setPosition({ lineNumber: l, column: i + 8 }); break; } }
    c.focus();
  }, uri);
  for (let i = 0; i < 5; i++) {
    await page.evaluate(u => window.__probe.control(u).trigger('spike', 'editor.action.showHover', {}), uri);
    await sleep(2500);
    const txt = await page.evaluate(() => [...document.querySelectorAll('.monaco-hover')].map(e => e.textContent.trim().slice(0, 200)).filter(Boolean));
    if (txt.length) return { attempt: i + 1, hover: txt };
  }
  return { attempt: null, hover: [] };
}

async function scenario(name, opts) {
  log('=== scenario', name);
  const { browser, page, shot } = await open(name);
  const out = { name, javaBefore: javaRss() };
  try {
    const dir = opts.inWs ? path.join(S, 'ws', `.scripts-${name}-${Date.now().toString(36)}`) : folder(name);
    fs.mkdirSync(dir, { recursive: true });
    if (opts.preRoot) await setup(page, dir);
    if (opts.addRoot) { await page.evaluate(u => window.__probe.addRoot(u), uriOf(dir)); await sleep(3000); }
    if (!opts.preRoot) await setup(page, dir);
    const uri = uriOf(path.join(dir, 'Script.kt'));
    const t0 = Date.now();
    if (opts.hold) { await page.evaluate(u => window.__probe.hold(u), uriOf(path.join(dir, 'ScriptFlowVariables.kt'))); await sleep(1500); }
    if (opts.visible) { out.visibleOpen = await page.evaluate(u => window.__probe.openVisible(u), uri); await sleep(1500); }
    if (opts.hidden) out.hiddenOpen = await page.evaluate(u => window.__probe.getOrCreateHidden(u), uri);
    if (opts.embed !== false) await embed(page, dir, !opts.noHide);
    out.t_embed_ms = Date.now() - t0;
    await sleep(1500);
    out.afterEmbed = await state(page, uri);
    const d = await waitDiagnostics(page, uri, opts.wait || 60000);
    out.firstDiagnosticsMs = d.ms; out.diagnostics = { theia: d.state.theia, monaco: d.state.monaco };
    out.models = d.state.models; out.managed = d.state.managed; out.roots = d.state.roots;
    if (opts.poke) {
      const t1 = Date.now(); let n = 0; let ok = null;
      while (Date.now() - t1 < 60000) {
        n++;
        await page.evaluate((u, t) => window.__probe.setText(u, t), uri, SCRIPT + ' '.repeat(n % 5));
        await sleep(2500);
        const st = await state(page, uri);
        if (st.monaco.some(m => /mismatch/i.test(m.msg))) { ok = { pokes: n, ms: Date.now() - t1, markers: st.monaco }; break; }
      }
      out.afterPoke = ok || { pokes: n, failed: true, markers: (await state(page, uri)).monaco };
    }
    if (opts.stale) {
      const bodies = [];
      for (let i = 0; i < 8; i++) bodies.push(HEADER + '\n'.repeat(i) + 'val x: Int = flow.all()\nflow.' + FOOTER);
      const final = HEADER + '\n\n\nval y: String = flow.all()\nflow.' + FOOTER;
      const t1 = Date.now();
      for (const b of bodies) { await page.evaluate((u, t) => window.__probe.setText(u, t), uri, b); await sleep(40); }
      await page.evaluate((u, t) => window.__probe.setText(u, t), uri, final);
      const seen = []; let landed = null;
      while (Date.now() - t1 < 30000) {
        const st = await state(page, uri);
        seen.push({ t: Date.now() - t1, m: st.monaco.map(m => m.line + ':' + m.msg.slice(0, 50)) });
        if (st.monaco.some(m => /but String was expected/.test(m.msg) && m.line === 6)) { landed = Date.now() - t1; break; }
        await sleep(200);
      }
      out.stale = { finalLandedMs: landed, distinctSnapshots: [...new Set(seen.map(x => JSON.stringify(x.m)))].map(x => JSON.parse(x)), samples: seen.length };
    }
    if (opts.embed !== false) {
      await shot('1-diag');
      out.completion = await complete(page, uri); await shot('2-completion');
      await page.keyboard.press('Escape');
      out.hover = await hover(page, uri); await shot('3-hover');
    }
    if (opts.explorer) { await page.evaluate(() => document.getElementById('spike-host')?.remove()); await sleep(500); await shot('4-explorer'); }
    out.javaAfter = javaRss();
  } catch (e) { out.error = String(e.stack || e).slice(0, 500); }
  fs.writeFileSync(path.join(import.meta.dirname, `result-${name}.json`), JSON.stringify(out, null, 2));
  console.log(JSON.stringify(out, null, 1));
  await browser.close();
  return out;
}

const SC = {
  embedded: { embed: true },
  hidden: { hidden: true },
  managed: { visible: true },
  workspace: { addRoot: true, explorer: true },
  holdWsPoke: { hold: true, addRoot: true, poke: true },
  wsPoke: { addRoot: true, poke: true },
  inWsHold: { inWs: true, hold: true, poke: true },
  inWsOnly: { inWs: true, poke: true },
  inWsHidden: { inWs: true, hidden: true },
  stale: { inWs: true, stale: true },
  holdOnly: { hold: true },
  holdWs: { hold: true, addRoot: true },
  workspacePre: { addRoot: true, preRoot: true }
};
const which = (process.env.SCEN || 'embedded').split(',');
for (const n of which) await scenario(n, SC[n]);
