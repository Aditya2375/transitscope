// Runs the search and the vetting tests on every star in docs/data/catalog.json and writes docs/data/results.json.
// Resumable: stars already in results.json are skipped, and it stops after MAX_SECONDS so it can be called repeatedly.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { analyze } from "../docs/eval.js";
const dir = new URL("../docs/data/", import.meta.url).pathname, maxMs = 1000 * (+process.env.MAX_SECONDS || 90);
const cat = JSON.parse(readFileSync(dir + "catalog.json")), file = dir + "results.json";
const res = existsSync(file) ? JSON.parse(readFileSync(file)) : {};
const t0 = Date.now(); let done = 0;
for (const c of cat) {
  if (res[c.kepid]) continue;
  if (Date.now() - t0 > maxMs) break;
  res[c.kepid] = analyze(readFileSync(`${dir}${c.kepid}.bin`)); done++;
}
writeFileSync(file, JSON.stringify(res));
console.log(`${done} analysed, ${Object.keys(res).length} of ${cat.length} in results.json`);
