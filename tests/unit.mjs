import { decode, flatten, rebin, runningMedian, median, mad, N, MISSING } from "../docs/lc.js";
import { bls, periodGrid, best, BIN_H } from "../docs/bls.js";
import { vet } from "../docs/vet.js";
import * as E from "../docs/eval.js";
let failed = 0;
const ok = (c, n) => { if (!c) { failed++; console.error("FAIL " + n); } };
const throws = (f, n) => { try { f(); ok(false, n); } catch { ok(true, n); } };
// seeded noise so every run is the same
let seed = 12345; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32;
const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
// synthetic star on the real 1-hour grid. dips: [period d, start d, width h, depth ppm, which cycles]
function star({ trend = 0, noise = 150, dips = [], gaps = [] } = {}) {
  const y = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    const t = i / 24; let v = noise * gauss() + trend * Math.sin(t / 8);
    for (const [P, t0, wH, d, pick] of dips) { const c = Math.floor((t - t0) / P); if (c >= 0 && (t - t0) - c * P < wH / 24 && (!pick || pick(c))) v -= d; }
    y[i] = v;
  }
  for (const [a, b] of gaps) for (let i = a; i < b; i++) y[i] = NaN;
  return y;
}
const run = (y) => { const f = flatten(y), r = rebin(f.y, BIN_H), s = f.sigma / Math.sqrt(BIN_H), g = periodGrid(2, 30, 1470); return { f, r, s, b: best(bls(r, s, g)), g }; };
const toBuf = (y) => { const v = new Int16Array(N); for (let i = 0; i < N; i++) v[i] = Number.isNaN(y[i]) ? MISSING : Math.round(y[i]); return new Uint8Array(v.buffer); };

// helpers
ok(median([3, 1, 2]) === 2 && median([1, 2, 3, 4]) === 2.5 && Number.isNaN(median([])), "median");
ok(Math.abs(mad([1, 2, 3, 4, 100]) - 1.4826 * 1) < 1e-9, "mad ignores an outlier");
{ const r = runningMedian(Float64Array.from([1, 1, 9, 1, 1]), 3); ok(r[2] === 1 && r[0] === 1, "running median removes a spike"); }
{ const r = runningMedian(Float64Array.from([1, NaN, 3]), 3); ok(r[0] === 1 && Number.isNaN(r[1]) && r[2] === 3, "running median skips gaps and keeps them"); }
ok(rebin(Float64Array.from([1, 3, 5, NaN]), 2).join() === "2,5", "rebin averages, keeps a bin with half its hours");
ok(Number.isNaN(rebin(Float64Array.from([NaN, NaN]), 2)[0]), "rebin leaves an empty bin empty");
ok(rebin(Float64Array.from([1, 3, NaN, NaN]), 4)[0] === 2 && Number.isNaN(rebin(Float64Array.from([1, NaN, NaN, NaN]), 4)[0]), "rebin needs at least half the hours");
throws(() => decode(new Uint8Array(10)), "decode rejects a wrong length");
{ const y = star(); const d = decode(toBuf(y)); ok(d.length === N && Math.abs(d[100] - Math.round(y[100])) < 1e-9, "decode round trip");
  const g = Int16Array.from({ length: N }, () => MISSING); ok(Number.isNaN(decode(new Uint8Array(g.buffer))[0]), "decode maps -32768 to NaN"); }
{ const g = periodGrid(2, 30, 1470); ok(g.length > 23000 && g.length < 24500 && Math.abs(g[0] - 30) < 1e-9 && g[g.length - 1] <= 2.0001 && g.every((p, i) => i === 0 || p < g[i - 1]), "period grid is dense, decreasing, from 30 to 2 days"); }

// flatten
{ const f = flatten(star({ trend: 3000, noise: 100 })); ok(f.sigma < 200 && f.sigma > 60, "flatten removes a slow 3000 ppm trend, leaves the noise: " + f.sigma);
  const raw = star({ trend: 3000, noise: 100 }); ok(mad(Array.from(raw)) > 1500, "negative control: the unflattened series is dominated by the trend"); }
{ const y = star({ noise: 100 }); y[500] += 20000; ok(Number.isNaN(flatten(y).y[500]), "flatten clips an upward flare"); const z = star({ noise: 100 }); z[500] -= 20000; ok(!Number.isNaN(flatten(z).y[500]), "flatten keeps a downward dip"); }

// search: recovers an injected planet and does not invent one
{ const { b } = run(star({ dips: [[7.3, 2.0, 4, 1500]] })); ok(Math.abs(b.period / 7.3 - 1) < 0.005 && b.depth > 700 && b.depth < 1800 && b.snr > 30, `BLS recovers an injected 7.3 d, 1500 ppm planet: ${b.period.toFixed(3)} ${Math.round(b.depth)}`); }
{ const { b } = run(star({ dips: [[19.1, 5.0, 6, 3000]], gaps: [[2000, 3500]] })); ok(Math.abs(b.period / 19.1 - 1) < 0.005, "recovers 19.1 d across a data gap: " + b.period.toFixed(3)); }
{ const { b } = run(star()); ok(b.snr < 8, "negative control: pure noise has no strong peak: " + b.snr.toFixed(1)); }
{ const { b } = run(star({ dips: [[7.3, 2.0, 4, 1500]] })); const q = run(star({ dips: [[7.3, 2.0, 4, 300]] })).b; ok(q.snr < b.snr, "a shallower dip has a lower SNR"); }

// bls on exact hand-made data (binDays 1, period 16 bins, a dip of 4 in every 16th bin)
{ const y = new Float64Array(128); for (let i = 0; i < 128; i++) y[i] = i % 16 === 3 ? -4 : 0;
  const r = bls(y, 1, [16], 1)[0], want = 4 / Math.sqrt(1 / 8 + 1 / 120); ok(Math.abs(r.snr - want) < 1e-9 && r.depth === 4 && r.phase === 3 / 16 && r.width === 1, "bls: exact SNR, depth and phase on hand-made data: " + JSON.stringify(r)); }
{ const y = new Float64Array(250); y[17] = -2000;
  const r = bls(y, 1, [250], 1)[0]; ok(r.snr < 1500 && r.width >= 3, "bls: a window with fewer than 3 points is not allowed to win: " + JSON.stringify(r)); }

{ const y = new Float64Array(128); for (let i = 0; i < 128; i++) y[i] = i % 16 === 3 ? -4 : 0; y[3] = NaN; y[19] = NaN;
  const r = bls(y, 1, [16], 1)[0], want = 4 / Math.sqrt(1 / 6 + 1 / 120); ok(Math.abs(r.snr - want) < 1e-9 && r.phase === 3 / 16, "bls: counts stay right when bins have different numbers of points: " + JSON.stringify(r)); }
ok(best([{ snr: 1, period: 5 }, { snr: 1, period: 6 }, { snr: 0.5, period: 7 }]).period === 5 && best([{ snr: 1, period: 5 }, { snr: 2, period: 6 }]).period === 6, "best takes the highest SNR, the first on a tie");

// vetting
{ const { r, s, b } = run(star({ dips: [[6.1, 1.0, 4, 2000]] })), v = vet(r, s, b);
  ok(v.oddEven < 3 && v.secondarySnr < 3 && Math.abs(v.depth - 2000) < 800, `a clean planet passes: oddEven ${v.oddEven.toFixed(1)} secondary ${v.secondarySnr.toFixed(1)} depth ${Math.round(v.depth)}`); }
{ const { r, s, b } = run(star({ dips: [[6.1, 1.0, 4, 2000], [12.2, 7.1, 4, 1500]] })), v = vet(r, s, b);
  ok(Math.abs(b.period / 6.1 - 1) < 0.01 && v.oddEven > 6, "unequal alternate dips are flagged by odd-even: " + v.oddEven.toFixed(1)); }
{ const { r, s, b } = run(star({ dips: [[6.1, 1.0, 4, 2500], [6.1, 1.0 + 3.05, 4, 700]] })), v = vet(r, s, b);
  ok(Math.abs(b.period / 6.1 - 1) < 0.01 && v.secondarySnr > 8 && v.secondaryRatio > 0.15 && v.secondaryRatio < 0.5, `a dip at phase 0.5 is flagged by the secondary test: ${v.secondarySnr.toFixed(1)} ratio ${v.secondaryRatio.toFixed(2)}`); }
{ const y = star({ dips: [[6.1, 1.0, 4, 2000]] }); const { r, s, b } = run(y); const w = { ...b, phase: (b.phase + 0.3) % 1 }; ok(vet(r, s, w).depth < 600, "negative control: vetting at the wrong phase finds no dip"); }

// results and tables use the same pieces
{ const a = E.analyze(toBuf(star({ dips: [[7.3, 2.0, 4, 1500]] }))); ok(Math.abs(a.period / 7.3 - 1) < 0.005 && a.snr > 30 && "oddEven" in a && "secondarySnr" in a, "analyze returns period, snr and vetting numbers"); }
{ const c = { period: 10 }; ok(E.kind(c, { period: 10.05 }) === "exact" && E.kind(c, { period: 10.2 }) === "miss" && E.kind(c, { period: 5.01 }) === "harmonic" && E.kind(c, { period: 20.1 }) === "harmonic", "kind: exact within 1%, half or double, otherwise miss"); }
const add2 = (cat, res, id, l, depth) => { cat.push({ kepid: id, label: l, split: "held", period: 5, name: "x" }); res[id] = { period: 5, depth, oddEven: 0, secondarySnr: 0, snr: depth }; };
{ const cat = [], res = {};
  const add = (id, l, split, depth) => { cat.push({ kepid: id, label: l, split, period: 5, name: "x" }); res[id] = { period: 5, depth, oddEven: 0, secondarySnr: 0, snr: depth }; };
  add(1, "CONFIRMED", "dev", 100); add(2, "CONFIRMED", "dev", 200); add(3, "FALSE POSITIVE", "dev", 9000); add(4, "FALSE POSITIVE", "dev", 12000); add(5, "CONFIRMED", "held", 300); add(6, "FALSE POSITIVE", "held", 400);
  ok(E.tune(cat, res, "depth", [50, 1000, 5000, 20000]) === 1000, "tune picks the dev threshold that separates the classes");
  { const c2 = cat.slice(), r2 = { ...res }; for (let i = 0; i < 3; i++) { add2(c2, r2, 10 + i, "FALSE POSITIVE", 30000); add2(c2, r2, 20 + i, "CONFIRMED", 15000); }
    ok(E.tune(c2, r2, "depth", [50, 1000, 5000, 20000]) === 1000, "tune ignores held-out stars even when they would change the best threshold"); }
  const t = E.classifierTable(cat, res)[0]; ok(t[1] === "2000" && t[3] === "0 of 1" && t[4] === "0 of 1" && t[5] === 50, "held rows use the dev threshold, not a held-out one: " + t.join());
  const rt = E.recoveryTable(cat, res); ok(rt.length === 4 && rt[0][2] === 2 && rt[0][3] === 2 && rt[3][2] === 1, "recovery table counts by class and split"); }
{ const y = new Float64Array(100); for (let i = 0; i < 100; i++) y[i] = [2, 3, 4].includes(i % 10) && i > 20 ? NaN : 0; y[3] = -5; y[13] = -5;
  const b = { period: 10 * BIN_H / 24, phase: 0.3, width: 1 }, v = vet(y, 1, b); ok(Number.isNaN(v.depth) && Number.isNaN(v.oddEven), "vet gives no number when fewer than 3 points are in the window"); }
{ const c = { name: "S", kepid: 1, label: "CONFIRMED", period: 7.3, depth: 1500 }, L = E.viewText(toBuf(star({ dips: [[7.3, 2.0, 4, 1500]] })), c).split("\n"), per = L[4], fold = L[8];
  ok(per.length === 64 && per.indexOf("█") >= 29 && per.indexOf("█") <= 31, "viewText: the periodogram peak for 7.3 d sits in column 30 of 64 on a log axis: " + per.indexOf("█"));
  ok(fold.length === 64 && fold.slice(0, 4).includes("█") && fold.slice(8) === "▁".repeat(56) && L[0].includes("star 1") && L[1].includes("exact"), "viewText: the folded dip is at the left edge, flat elsewhere"); }
throws(() => E.analyze(new Uint8Array(10)), "analyze rejects a bad file");
console.log(failed ? `unit: ${failed} FAILURES` : "unit: all pass");
process.exit(failed ? 1 : 0);
