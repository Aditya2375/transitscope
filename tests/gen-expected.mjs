// regenerates tests/expected.json from the stored results. Run by hand after an intended change, then review the diff.
import { readFileSync, writeFileSync } from "node:fs";
import * as E from "../docs/eval.js";
const d = new URL("../docs/data/", import.meta.url), cat = JSON.parse(readFileSync(new URL("catalog.json", d))), res = JSON.parse(readFileSync(new URL("results.json", d)));
const t = { cfg: E.CFG, recovery: E.recoveryTable(cat, res), features: E.featureTable(cat, res), classifiers: E.classifierTable(cat, res) };
writeFileSync(new URL("./expected.json", import.meta.url), JSON.stringify(t, null, 1) + "\n");
