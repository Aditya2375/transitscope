import { decode, flatten, rebin } from "./lc.js";
import { bls, periodGrid, best, BIN_H } from "./bls.js";
import { vet } from "./vet.js";

export const CFG = { pmin: 2, pmax: 30, span: 1470, tol: 0.01 };
let grid = null;
export const grid_ = () => (grid ??= periodGrid(CFG.pmin, CFG.pmax, CFG.span));
// one star: flatten, bin, search, vet. buf is the star's .bin file.
export function search(buf) {
  const f = flatten(decode(buf)), y = rebin(f.y, BIN_H), sigma = f.sigma / Math.sqrt(BIN_H), spec = bls(y, sigma, grid_()), b = best(spec);
  return { y, sigma, spec, b };
}
export function analyze(buf) {
  const { y, sigma, b } = search(buf), v = vet(y, sigma, b);
  return { period: b.period, snr: b.snr, depth: b.depth, phase: b.phase, width: b.width, ...v, sigma };
}

// ---------- tables, computed from the catalog and the results file ----------
const r1 = (x) => Math.round(x * 10) / 10;
export const kind = (c, r) => { const q = r.period / c.period; return Math.abs(q - 1) < CFG.tol ? "exact" : Math.abs(q - 0.5) < CFG.tol / 2 || Math.abs(q - 2) < CFG.tol * 2 ? "harmonic" : "miss"; };
const LAB = { CONFIRMED: "planet", "FALSE POSITIVE": "false positive" };
export const label = (c) => LAB[c.label];
const groups = (cat) => [["planet", "dev"], ["planet", "held"], ["false positive", "dev"], ["false positive", "held"]].map(([l, s]) => [l, s, cat.filter((c) => label(c) === l && c.split === s)]);
// 1. did the search find the period the archive lists?
export function recoveryTable(cat, res) {
  return groups(cat).map(([l, s, cs]) => { const k = { exact: 0, harmonic: 0, miss: 0 }; for (const c of cs) k[kind(c, res[c.kepid])]++; return [l, s, cs.length, k.exact, k.harmonic, k.miss]; });
}
const med = (a) => { const s = [...a].sort((x, y) => x - y); return s.length & 1 ? s[s.length >> 1] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2; };
// 2. what the vetting numbers look like, medians, all stars of a class
export function featureTable(cat, res) {
  return ["planet", "false positive"].map((l) => { const cs = cat.filter((c) => label(c) === l), rs = cs.map((c) => res[c.kepid]); return [l, cs.length, Math.round(med(rs.map((r) => r.depth))), r1(med(rs.map((r) => r.oddEven))), r1(med(rs.map((r) => r.secondarySnr))), Math.round(med(rs.map((r) => r.snr)))]; });
}
// 3. single tests as false-positive flags. A star is flagged when its feature is above a threshold chosen on the dev stars.
export const TESTS = { "dip depth (ppm)": ["depth", [2000, 4000, 6000, 8000, 10000, 15000, 20000]], "odd-even difference (sigma)": ["oddEven", [2, 3, 4, 5, 6, 8, 10, 15, 20]], "secondary dip (sigma)": ["secondarySnr", [3, 5, 8, 10, 15, 20, 30, 50]], "search SNR": ["snr", [100, 200, 300, 500, 1000, 2000]] };
const flag = (r, rules) => rules.some(([f, t]) => r[f] > t);
function score(cs, res, rules) {
  let tp = 0, fp = 0, pos = 0, neg = 0;
  for (const c of cs) { const f = flag(res[c.kepid], rules), isFp = label(c) === "false positive"; if (isFp) { pos++; if (f) tp++; } else { neg++; if (f) fp++; } }
  return { tp, pos, fp, neg, bal: pos && neg ? (tp / pos + (neg - fp) / neg) / 2 : NaN };
}
export function tune(cat, res, feature, grid) {
  const dev = cat.filter((c) => c.split === "dev"); let bestT = grid[0], bestS = -1;
  for (const t of grid) { const s = score(dev, res, [[feature, t]]).bal; if (s > bestS) { bestS = s; bestT = t; } }   // first maximum wins
  return bestT;
}
export function classifierTable(cat, res) {
  const dev = cat.filter((c) => c.split === "dev"), held = cat.filter((c) => c.split === "held"), out = [], chosen = [];
  const row = (name, rules) => { const d = score(dev, res, rules), h = score(held, res, rules); out.push([name, rules.map(([, t]) => t).join(" / "), r1(100 * d.bal), `${h.tp} of ${h.pos}`, `${h.fp} of ${h.neg}`, r1(100 * h.bal)]); };
  for (const [name, [f, grid]] of Object.entries(TESTS)) { const t = tune(cat, res, f, grid); chosen.push([f, t]); row(name, [[f, t]]); }
  row("any of the first three", chosen.slice(0, 3));
  return out;
}

// ---------- text view of one star: periodogram, folded light curve, vetting numbers ----------
const BARS = "▁▂▃▄▅▆▇█";
const COLS = 64;
export function viewText(buf, c) {
  const { y, sigma, spec, b } = search(buf), v = vet(y, sigma, b), binDays = BIN_H / 24;
  const lo = Math.log(CFG.pmin), hi = Math.log(CFG.pmax), top = new Array(COLS).fill(0);
  for (const s of spec) { const k = Math.min(COLS - 1, Math.floor(((Math.log(s.period) - lo) / (hi - lo)) * COLS)); top[k] = Math.max(top[k], s.snr); }
  const mx = Math.max(...top), bar = (x, m) => BARS[Math.max(0, Math.min(7, Math.floor((x / m) * 7.999)))];
  const sum = new Array(COLS).fill(0), cnt = new Array(COLS).fill(0);
  for (let i = 0; i < y.length; i++) if (!Number.isNaN(y[i])) { const x = (i * binDays) / b.period, k = Math.floor((((x - Math.floor(x)) - b.phase + 1) % 1) * COLS); sum[k] += y[i]; cnt[k]++; }
  const fold = sum.map((s, k) => (cnt[k] ? -s / cnt[k] : 0)), fm = Math.max(...fold, 1), flo = Math.min(...fold, 0);
  const ratio = b.period / c.period;
  return [
    `${c.name}  star ${c.kepid}  archive: ${label(c)}, period ${c.period.toFixed(3)} d, depth ${Math.round(c.depth)} ppm`,
    `search: best period ${b.period.toFixed(3)} d (${ratio.toFixed(3)} times the archive period: ${kind(c, { period: b.period })}), dip ${Math.round(v.depth)} ppm, ${b.width * BIN_H} h wide, SNR ${Math.round(b.snr)}`, "",
    `periodogram, best SNR per slice of log period, 2 to 30 days (peak ${Math.round(mx)})`, top.map((x) => bar(x, mx)).join(""), `${"2 d".padEnd(COLS - 4)}30 d`, "",
    `light curve folded at the best period (dips drawn upward, dip starts at the left edge)`, fold.map((x) => bar(x - flo, fm - flo)).join(""), "",
    `vetting: odd-even difference ${r1(v.oddEven)} sigma, secondary dip ${r1(v.secondarySnr)} sigma (${r1(v.secondaryRatio * 100)}% of the main dip), ${v.inTransit} bins in transit`,
  ].join("\n");
}
