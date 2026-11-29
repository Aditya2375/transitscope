// Light curve helpers. A star's file is 35,280 int16 values: parts per million from 1 on a 1-hour grid starting at
// BKJD 130 (-32768 means no data). See tools/prep.py.
export const T0 = 130, HOUR = 1 / 24, N = 35280, MISSING = -32768;
export function decode(buf) {
  const v = new Int16Array(buf.buffer ? buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) : buf);
  if (v.length !== N) throw new Error("unexpected light curve length " + v.length);
  const out = new Float64Array(N);
  for (let i = 0; i < N; i++) out[i] = v[i] === MISSING ? NaN : v[i];
  return out;
}
// running median over `win` bins, ignoring gaps; used to remove slow stellar and instrument trends
export function runningMedian(y, win) {
  const out = new Float64Array(y.length), half = win >> 1;
  for (let i = 0; i < y.length; i++) {
    const w = []; for (let j = Math.max(0, i - half); j <= Math.min(y.length - 1, i + half); j++) if (!Number.isNaN(y[j])) w.push(y[j]);
    if (!w.length || Number.isNaN(y[i])) { out[i] = NaN; continue; }
    w.sort((a, b) => a - b); out[i] = w.length & 1 ? w[w.length >> 1] : (w[(w.length >> 1) - 1] + w[w.length >> 1]) / 2;
  }
  return out;
}
export function median(a) { const s = [...a].sort((x, y) => x - y); return s.length ? (s.length & 1 ? s[s.length >> 1] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : NaN; }
export const mad = (a) => { const m = median(a); return 1.4826 * median(a.map((x) => Math.abs(x - m))); };
// flatten: subtract the running median, clip points more than 4 robust sigma above (flares, cosmic rays)
export function flatten(y, win = 72) {
  const trend = runningMedian(y, win), r = new Float64Array(y.length);
  for (let i = 0; i < y.length; i++) r[i] = Number.isNaN(y[i]) ? NaN : y[i] - trend[i];
  const vals = []; for (const x of r) if (!Number.isNaN(x)) vals.push(x);
  const s = mad(vals);
  for (let i = 0; i < r.length; i++) if (r[i] > 4 * s) r[i] = NaN;
  return { y: r, sigma: s };
}
// average k hours into one bin, needing at least half the hours present
export function rebin(y, k) {
  const n = Math.floor(y.length / k), out = new Float64Array(n);
  for (let i = 0; i < n; i++) { let s = 0, c = 0; for (let j = 0; j < k; j++) { const v = y[i * k + j]; if (!Number.isNaN(v)) { s += v; c++; } } out[i] = c * 2 >= k ? s / c : NaN; }
  return out;
}
