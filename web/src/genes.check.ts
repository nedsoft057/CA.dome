// Checks the JS port against vectors printed by the Gno package.
// Run: npm test
import { readFileSync } from "node:fs";
import { breed, clash, hex, parseHex, random } from "./genes.ts";
import { clashWith, statsFor } from "./combat.ts";

const lines = readFileSync(new URL("./vectors.txt", import.meta.url), "utf8").trim().split("\n");
let fails = 0;
for (let i = 0; i < lines.length; i++) {
  const p = lines[i].split(" ");
  const a = parseHex(p[1]), b = parseHex(p[2]);
  if (p[0] === "B") {
    const n = (i / 2) | 0;
    if (hex(random("va" + n)) !== p[1] || hex(random("vb" + n)) !== p[2]) { console.log("random mismatch", n); fails++; }
    const br = breed(a, b, p[3]);
    const marks = br.child.map((_, k) => (br.mutated[k] ? "m" : br.blended[k] ? "x" : br.fromA[k] ? "a" : "b")).join("");
    if (hex(br.child) !== p[4] || marks !== p[5]) { console.log("breed mismatch", lines[i], hex(br.child), marks); fails++; }
  } else {
    const r = clash(a, b, p[3]);
    const got = [String(r.winner), ...r.rounds.map((x) => `${x.bidA}/${x.bidB}/${x.energyA}/${x.energyB}/${x.winner}`)].join(" ");
    if (got !== p.slice(4).join(" ")) { console.log("clash mismatch\n want", p.slice(4).join(" "), "\n got ", got); fails++; }
  }
}
// p/combat: fights with earned stats
const combat = readFileSync(new URL("./combat_vectors.txt", import.meta.url), "utf8").trim().split("\n");
for (const line of combat) {
  const [, a, b, s1, s2, seed, w, ...rounds] = line.split(" ");
  const [fa, wa] = s1.split(",").map(Number), [fb, wb] = s2.split(",").map(Number);
  const r = clashWith(parseHex(a), parseHex(b), statsFor(fa, wa), statsFor(fb, wb), seed);
  const got = [String(r.winner), ...r.rounds.map((x) => `${x.bidA}/${x.bidB}/${x.energyA}/${x.energyB}/${x.winner}`)].join(" ");
  if (got !== [w, ...rounds].join(" ")) { console.log("combat mismatch\n want", [w, ...rounds].join(" "), "\n got ", got); fails++; }
}
console.log(fails === 0 ? `all ${lines.length + combat.length} vectors match the chain (${lines.length} genes, ${combat.length} combat)` : `${fails} mismatches`);
process.exit(fails ? 1 : 0);
