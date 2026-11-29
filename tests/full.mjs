// slow check (about 90 s): recompute all 60 stars and compare with docs/data/results.json. Run with `make full`.
import { readFileSync } from "node:fs";
import * as E from "../docs/eval.js";
const d = new URL("../docs/data/", import.meta.url), cat = JSON.parse(readFileSync(new URL("catalog.json", d))), res = JSON.parse(readFileSync(new URL("results.json", d)));
let bad = 0;
for (const c of cat) { const a = JSON.parse(JSON.stringify(E.analyze(readFileSync(new URL(c.kepid + ".bin", d))))); if (JSON.stringify(a) !== JSON.stringify(res[c.kepid])) { bad++; console.error("DIFF " + c.kepid); } }
console.log(bad ? `full: ${bad} stars differ` : "full: all 60 stars recompute to results.json");
process.exit(bad ? 1 : 0);
