// Box least squares transit search, written from the published idea (Kovacs, Zucker, Mazeh 2002): fold the light curve at
// each trial period and find the box-shaped dip with the most significant depth.
export const BIN_H = 2;                                   // search bins, hours
export const WIDTHS = [1, 2, 3, 4];                       // box widths in bins: 2, 4, 6, 8 hours
export function periodGrid(pmin, pmax, span, minDur = BIN_H * WIDTHS[WIDTHS.length - 1] / 24 / 2) {
  const ps = []; let f = 1 / pmax;
  while (f <= 1 / pmin) { ps.push(1 / f); f += (minDur * f) / span; }
  return ps;
}
// y: flattened, binned light curve with NaN gaps, one value per BIN_H hours; sigma: its noise level
export function bls(y, sigma, periods, binDays = BIN_H / 24) {
  const idx = [], val = []; for (let i = 0; i < y.length; i++) if (!Number.isNaN(y[i])) { idx.push(i); val.push(y[i]); }
  const nv = idx.length, vi = Float64Array.from(idx), vy = Float64Array.from(val); let total = 0; for (let q = 0; q < nv; q++) total += vy[q];
  const out = new Array(periods.length);
  for (let k = 0; k < periods.length; k++) {
    const P = periods[k], nb = Math.max(2 * WIDTHS[WIDTHS.length - 1], Math.round(P / binDays));
    const sum = new Float64Array(nb), cnt = new Float64Array(nb), inv = binDays / P;
    for (let q = 0; q < nv; q++) { const x = vi[q] * inv, b = ((x - Math.floor(x)) * nb) | 0; sum[b] += vy[q]; cnt[b]++; }
    let best = { snr: -Infinity, depth: 0, phase: 0, width: 0 };
    for (const w of WIDTHS) {
      let s = 0, c = 0; for (let b = 0; b < w; b++) { s += sum[b]; c += cnt[b]; }
      for (let b = 0; b < nb; b++) {
        if (c >= 3 && nv - c >= 3) {
          const inMean = s / c, outMean = (total - s) / (nv - c), depth = outMean - inMean, snr = depth / (sigma * Math.sqrt(1 / c + 1 / (nv - c)));
          if (snr > best.snr) best = { snr, depth, phase: b, width: w };
        }
        s += sum[(b + w) % nb] - sum[b]; c += cnt[(b + w) % nb] - cnt[b];
      }
    }
    out[k] = { period: P, snr: best.snr, depth: best.depth, phase: best.phase / nb, width: best.width, nb };
  }
  return out;
}
export function best(spec) { let b = spec[0]; for (const s of spec) if (s.snr > b.snr) b = s; return b; }
