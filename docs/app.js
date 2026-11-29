import * as E from "./eval.js";
const $ = (sel) => document.querySelector(sel);
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (k === "text") el.textContent = v; else el.setAttribute(k, v); }
  for (const kid of kids.flat(9)) if (kid !== null && kid !== undefined) el.append(kid);
  return el;
}
function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); }
function into(sel, ...kids) { const el = $(sel); clear(el); el.append(...kids.flat(9).filter((k) => k !== null && k !== undefined)); return el; }

// ---------- data (same-origin files under data/ only) ----------
let cat = null, res = null;
async function json(name) { const r = await fetch("data/" + name); if (!r.ok) throw new Error(name + " " + r.status); return r.json(); }
async function bin(kepid) { const r = await fetch("data/" + kepid + ".bin"); if (!r.ok) throw new Error(kepid + " " + r.status); return new Uint8Array(await r.arrayBuffer()); }
async function load() { if (!cat) { [cat, res] = await Promise.all([json("catalog.json"), json("results.json")]); } }

// ---------- playground ----------
const S = { k: 7778437 };
let token = 0;
function initPlay() {
  const el = $("#k-select");
  el.addEventListener("change", () => { S.k = +el.value; draw(); setHash(); });
}
async function draw() {
  await load();
  const el = $("#k-select");
  if (!el.options.length) for (const c of cat) el.append(h("option", { value: String(c.kepid), text: `${c.name}  ${E.label(c)}  ${c.period.toFixed(2)} d  (${c.split})` }));
  el.value = String(S.k);
  const my = ++token, c = cat.find((x) => x.kepid === S.k);
  into("#trace", document.createTextNode("Searching 24,000 trial periods in your browser, about two seconds..."));
  into("#status", h("span", { class: "chip", text: "searching" }));
  const buf = await bin(S.k);
  await new Promise((r) => setTimeout(r, 20));
  if (my !== token) return;
  const text = E.viewText(buf, c), r = res[c.kepid];
  into("#trace", document.createTextNode(text));
  into("#status", ...[["archive", E.label(c)], ["period found", E.kind(c, r)], ["search SNR", Math.round(r.snr)]].map(([k, x]) => h("span", { class: "chip", text: `${k} ${x}` })));
}

// ---------- results ----------
async function results() {
  await load();
  const table = (title, head, rows, note) => [h("h2", { text: title }), h("div", { class: "table-scroll" }, h("table", {}, h("thead", {}, h("tr", {}, head.map((t) => h("th", { text: t })))), h("tbody", {}, rows.map((r) => h("tr", {}, r.map((c) => h("td", { text: String(c) }))))))), note ? h("p", { class: "fine", text: note }) : null];
  const out = [];
  out.push(...table("1. Did the search find the archive's period?", ["Class", "Split", "Stars", "Exact (1%)", "Half or double", "Missed"], E.recoveryTable(cat, res), "Search range 2 to 30 days. Half or double means the search locked onto P/2 or 2P."));
  out.push(...table("2. What the vetting numbers look like (medians)", ["Class", "Stars", "Dip depth (ppm)", "Odd-even (sigma)", "Secondary dip (sigma)", "Search SNR"], E.featureTable(cat, res), "Dip depths are clipped at about 32,000 ppm in the stored files."));
  out.push(...table("3. Single tests as false-positive flags", ["Test", "Threshold from dev", "Dev balanced accuracy %", "Held: false positives flagged", "Held: planets wrongly flagged", "Held balanced accuracy %"], E.classifierTable(cat, res), "Each threshold is the first maximum of dev balanced accuracy on a fixed grid. Dev has 40 stars and held has 20."));
  into("#results-grid", out);
}

// ---------- routing: #play/<kepid> ----------
function setHash() { if (!location.hash || location.hash.startsWith("#play")) history.replaceState(null, "", `#play/${S.k}`); }
async function parse(hash) {
  const [tab, p] = hash.slice(1).split("/");
  if (tab !== "play" || p === undefined) return;
  await load();
  if (cat.some((c) => String(c.kepid) === p)) S.k = +p;
}
let built = false;
function route() {
  const name = ["play", "results", "method"].includes(location.hash.slice(1).split("/")[0]) ? location.hash.slice(1).split("/")[0] : "play";
  if (name === "play") { parse(location.hash).then(draw); }
  if (name === "results" && !built) { built = true; results(); }
  for (const a of document.querySelectorAll("nav .tab")) a.classList.toggle("on", a.dataset.tab === name);
  for (const s of document.querySelectorAll(".panel")) s.classList.toggle("hidden", s.id !== `tab-${name}`);
}
initPlay();
route();
addEventListener("hashchange", route);
