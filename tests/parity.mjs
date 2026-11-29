// locks the three tables cell by cell, locks the stored results against a fresh run on four stars, and checks the data files.
// The claim checks are loose range checks on sentences in the README and Results tab, not exact locks.
import { readFileSync, statSync } from "node:fs";
import * as E from "../docs/eval.js";
const d = new URL("../docs/data/", import.meta.url), exp = JSON.parse(readFileSync(new URL("./expected.json", import.meta.url), "utf8"));
const cat = JSON.parse(readFileSync(new URL("catalog.json", d))), res = JSON.parse(readFileSync(new URL("results.json", d)));
let failed = 0;
const ok = (c, n) => { if (!c) { failed++; console.error("FAIL " + n); } };
const same = (a, b, n) => ok(JSON.stringify(a) === JSON.stringify(b), n);
same(E.CFG, exp.cfg, "config");
same(E.recoveryTable(cat, res), exp.recovery, "table 1 locked");
same(E.featureTable(cat, res), exp.features, "table 2 locked");
same(E.classifierTable(cat, res), exp.classifiers, "table 3 locked");
// the data
const n = (l, s) => cat.filter((c) => c.label === l && (!s || c.split === s)).length;
ok(cat.length === 60 && n("CONFIRMED") === 30 && n("FALSE POSITIVE") === 30, "60 stars, 30 and 30");
ok(n("CONFIRMED", "held") === 10 && n("FALSE POSITIVE", "held") === 10 && n("CONFIRMED", "dev") === 20 && n("FALSE POSITIVE", "dev") === 20, "dev 40 and held 20, a third of each class held out");
ok(new Set(cat.map((c) => c.kepid)).size === 60 && cat.every((c) => res[c.kepid] && statSync(new URL(c.kepid + ".bin", d)).size === 70560), "every star has a 70,560 byte file and a result");
ok(Object.keys(res).length === 60, "results has exactly the 60 stars");
// stored results equal a fresh run
for (const id of [cat.find((c) => c.label === "CONFIRMED" && c.split === "dev"), cat.find((c) => c.label === "CONFIRMED" && c.split === "held"), cat.find((c) => c.label === "FALSE POSITIVE" && c.split === "dev"), cat.find((c) => c.label === "FALSE POSITIVE" && c.split === "held")]) {
  const a = E.analyze(readFileSync(new URL(id.kepid + ".bin", d)));
  same(JSON.parse(JSON.stringify(a)), res[id.kepid], `star ${id.kepid} recomputed equals results.json`);
}
// claims
const R = (l, s) => exp.recovery.find((r) => r[0] === l && r[1] === s), F = (l) => exp.features.find((r) => r[0] === l), C = (name) => exp.classifiers.find((r) => r[0].startsWith(name));
const all = (l) => [R(l, "dev"), R(l, "held")].reduce((a, r) => a + r[3], 0);
ok(all("planet") === 26 && all("false positive") === 27, "README: exact period found for 26 of 30 planets and 27 of 30 false positives");
ok(F("false positive")[2] > 10 * F("planet")[2] && F("planet")[2] < 1000 && F("false positive")[2] > 10000, "README: median dip depth 485 ppm for planets, 16,680 for false positives");
ok(C("dip depth")[3] === "7 of 10" && C("dip depth")[4] === "1 of 10", "README: depth rule on held-out flags 7 of 10 false positives and 1 of 10 planets");
ok(exp.classifiers.every((r) => r[0] === "dip depth (ppm)" || r[5] <= C("dip depth")[5]), "README: no other test beats the depth rule on held-out balanced accuracy");
console.log(failed ? `parity: ${failed} FAILURES` : "parity: all locks hold");
process.exit(failed ? 1 : 0);
