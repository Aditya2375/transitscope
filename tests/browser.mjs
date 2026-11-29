import * as E from "../docs/eval.js";
// browser end-to-end: serve docs/, drive the real page, assert the engine runs in-browser
// and the interactive flows work. needs @playwright/test.
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { join, extname } from "node:path";
import { chromium } from "@playwright/test";

const root = new URL("..", import.meta.url).pathname;
const docs = join(root, "docs");
const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".json": "application/json", ".bin": "application/octet-stream" };
const server = createServer((req, res) => {
  const path = join(docs, req.url === "/" ? "index.html" : decodeURIComponent(req.url.split("?")[0]));
  let body;
  try { body = readFileSync(path); } catch { res.writeHead(404); res.end("nope"); return; }
  res.writeHead(200, { "content-type": MIME[extname(path)] || "application/octet-stream" });
  res.end(body);
});
await new Promise((r) => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}/`;

let failed = 0;
function ok(cond, name) { if (cond) console.log("ok - " + name); else { failed++; console.error("FAIL " + name); } }

const dd = join(docs, "data"), cat = JSON.parse(readFileSync(join(dd, "catalog.json"))), res = JSON.parse(readFileSync(join(dd, "results.json")));
const byId = (id) => cat.find((c) => c.kepid === id);
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  const errors = [], reqs = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("request", (r) => reqs.push(r.url()));
  await page.goto(base);
  await page.waitForSelector("#status .chip");
  const TR = () => page.textContent("#trace");
  const chips = () => page.$$eval("#status .chip", (e) => e.map((x) => x.textContent));
  ok(errors.length === 0, "page loads with no JS errors" + (errors.length ? ": " + errors[0] : ""));
  ok(!/null|undefined|NaN/.test((await TR()) + (await chips()).join(" ")), "no stray null or undefined on the playground");
  ok((await page.$$eval("#k-select option", (o) => o.length)) === 60, "the star list has 60 stars");
  const check = async (id) => {
    await page.selectOption("#k-select", String(id));
    await page.waitForFunction((n) => document.querySelector("#trace").textContent.includes("star " + n), id, { timeout: 30000 });
    const c = byId(id), r = res[id], name = `${c.name} ${id}`;
    ok((await TR()) === E.viewText(readFileSync(join(dd, id + ".bin")), c), `${name}: the view equals Node`);
    ok(JSON.stringify(await chips()) === JSON.stringify([`archive ${E.label(c)}`, `period found ${E.kind(c, r)}`, `search SNR ${Math.round(r.snr)}`]), `${name}: chips equal Node`);
  };
  const picks = [cat.find((c) => c.label === "CONFIRMED" && c.split === "dev"), cat.find((c) => c.label === "FALSE POSITIVE" && c.split === "held"), cat.find((c) => c.label === "FALSE POSITIVE" && E.kind(c, res[c.kepid]) === "harmonic"), cat.find((c) => c.label === "CONFIRMED" && E.kind(c, res[c.kepid]) === "miss")];
  for (const p of picks) await check(p.kepid);
  ok((await page.$$eval("#trace *", (e) => e.length)) === 0, "the view has no child elements (all text)");
  const origin = new URL(base).origin;
  ok(reqs.every((u) => u.startsWith(origin + "/")), "every request goes to the same origin");

  await page.click('[data-tab="results"]');
  await page.waitForSelector("#results-grid table", { timeout: 60000 });
  ok((await page.$$eval("#results-grid table", (t) => t.length)) === 3, "results lists three tables");
  ok(!/null|undefined|NaN/.test(await page.textContent("#results-grid")), "results contain no null, undefined or NaN");
  const rows = await page.$$eval("#results-grid table", (t) => t.map((x) => [...x.querySelectorAll("tbody tr")].map((r) => [...r.children].map((c) => c.textContent))));
  [E.recoveryTable(cat, res), E.featureTable(cat, res), E.classifierTable(cat, res)].forEach((t, i) => {
    const want = t.map((r) => r.map(String));
    ok(JSON.stringify(rows[i]) === JSON.stringify(want), `table ${i + 1} equals Node (all ${want.length} rows)`);
  });

  const dl = picks[1].kepid, d = await browser.newPage();
  await d.goto(base + "#play/" + dl); await d.waitForSelector("#status .chip");
  ok((await d.$eval("#k-select", (e) => e.value)) === String(dl), "deep link selects the star");
  await d.close();
  const f = await browser.newPage();
  await f.goto(base + "#play/zzz"); await f.waitForSelector("#status .chip");
  ok((await f.$eval("#k-select", (e) => e.value)) === "7778437" && !/zzz/.test(await f.textContent("#trace")), "unknown deep-link star falls back to the default");
  await f.close();

  const TAB_SEL = { "#results": "#results-grid table", "#method": "#tab-method dl", "#play": "#status .chip", ["#play/" + dl]: "#status .chip" };
  for (const [hash, tab] of [["#results", "results"], ["#method", "method"], ["#play/" + dl, "play"]]) {
    const c = await browser.newPage(); const errs = []; c.on("pageerror", (e) => errs.push(String(e)));
    await c.goto(base + hash); await c.waitForSelector(TAB_SEL[hash], { timeout: 60000 });
    const on = await c.$eval("nav .tab.on", (e) => e.dataset.tab), vis = await c.$$eval(".panel", (p) => p.filter((x) => !x.classList.contains("hidden")).map((x) => x.id));
    ok(on === tab && JSON.stringify(vis) === JSON.stringify(["tab-" + tab]) && errs.length === 0, `cold load of ${hash} shows only the ${tab} tab: ${on} ${vis}`);
    if (tab === "results") ok((await c.$$eval("#results-grid table", (t) => t.length)) === 3, "cold #results builds three tables");
    await c.close();
  }
  for (const width of [1100, 390, 320]) for (const hash of Object.keys(TAB_SEL)) {
    const c = await browser.newPage({ viewport: { width, height: 800 } });
    await c.goto(base + hash); await c.waitForSelector(TAB_SEL[hash], { timeout: 60000 }); await c.waitForTimeout(200);
    const r = await c.evaluate(() => { const hd = document.querySelector("header").getBoundingClientRect().bottom, lede = document.querySelector(".panel:not(.hidden)").firstElementChild.getBoundingClientRect(); return { y: Math.round(scrollY), hd: Math.round(hd), top: Math.round(lede.top), bottom: Math.round(lede.bottom) }; });
    ok(r.y === 0 && r.top >= r.hd - 1, `cold ${hash} at ${width}px starts at the top, first paragraph below the header: ${JSON.stringify(r)}`);
    await c.close();
  }

  for (const width of [390, 320]) {
    const m = await browser.newPage({ viewport: { width, height: 800 } });
    for (const tab of ["play", "results", "method"]) {
      await m.goto(base + "#" + tab); await m.waitForSelector("#tab-" + tab + ":not(.hidden)");
      if (tab === "results") await m.waitForSelector("#results-grid table", { timeout: 60000 });
      if (tab === "play") await m.waitForSelector("#status .chip");
      const r = await m.evaluate((w) => {
        const out = [...document.querySelectorAll("body *")].filter((e) => !e.closest("pre, .table-scroll, svg") && e.getBoundingClientRect().width > 0 && e.getBoundingClientRect().right > w + 0.5).map((e) => e.tagName + "." + e.className + " " + Math.round(e.getBoundingClientRect().right));
        const tables = [...document.querySelectorAll("table")].filter((t) => t.offsetParent !== null && !t.closest(".table-scroll") && t.getBoundingClientRect().right > w + 0.5).length;
        return { out: out.slice(0, 3), tables, doc: document.documentElement.scrollWidth - document.documentElement.clientWidth };
      }, width);
      ok(r.out.length === 0 && r.doc <= 0 && r.tables === 0, `no overflow at ${width}px on #${tab}: ${JSON.stringify(r)}`);
    }
    await m.close();
  }
  await page.click('[data-tab="method"]');
  const meth = await page.textContent("#tab-method") + await page.textContent("footer");
  ok(meth.includes("NASA Exoplanet Archive") && meth.includes("MAST") && meth.includes("public domain") && meth.includes("Raw files are not in this repository"), "method tab credits NASA and MAST and says raw files are not shipped");
  ok(meth.includes("clipped") && meth.includes("a lower cut was not tried") && meth.includes("9 of the 30 planet stars") && meth.includes("small-sample") && meth.includes("not a planet-discovery tool"), "method tab states the limits");
} finally {
  await browser.close();
  server.close();
}
console.log(failed ? `browser: ${failed} FAILURES` : "browser: all flows pass");
process.exit(failed ? 1 : 0);
