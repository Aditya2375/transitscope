// Vetting tests at a candidate period: the checks a human would do before believing a dip is a planet.
import { BIN_H } from "./bls.js";

// depth (mean outside minus mean inside) and its standard error for the bins in a phase window. `skip` drops a second
// window from the baseline (the secondary test must not see the primary dip as part of the baseline).
function windowStats(y, sigma, P, phase0, wBins, pick, skip = null, binDays = BIN_H / 24) {
  let sIn = 0, nIn = 0, sOut = 0, nOut = 0;
  for (let i = 0; i < y.length; i++) {
    if (Number.isNaN(y[i])) continue;
    const t = i * binDays, cyc = Math.floor(t / P), ph = t / P - cyc, nb = P / binDays;
    const pos = ((ph - phase0 + 1) % 1) * nb;                       // bins since the start of the window
    if (pick && !pick(cyc)) continue;
    if (skip && ((ph - skip.phase + 1) % 1) * nb < skip.wBins) continue;   // keep another window out of the baseline
    if (pos < wBins) { sIn += y[i]; nIn++; } else { sOut += y[i]; nOut++; }
  }
  if (nIn < 3 || nOut < 3) return { depth: NaN, se: NaN, n: nIn };
  return { depth: sOut / nOut - sIn / nIn, se: sigma * Math.sqrt(1 / nIn + 1 / nOut), n: nIn };
}
export function vet(y, sigma, b) {
  const P = b.period, w = b.width, ph = b.phase;
  const all = windowStats(y, sigma, P, ph, w, null), odd = windowStats(y, sigma, P, ph, w, (c) => c % 2 === 1), even = windowStats(y, sigma, P, ph, w, (c) => c % 2 === 0);
  const sec = windowStats(y, sigma, P, (ph + 0.5) % 1, w, null, { phase: ph, wBins: w });
  const oddEven = Math.abs(odd.depth - even.depth) / Math.hypot(odd.se, even.se);
  return { depth: all.depth, snr: all.depth / all.se, oddEven, secondarySnr: sec.depth / sec.se, secondaryRatio: sec.depth / all.depth, inTransit: all.n };
}
