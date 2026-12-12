// How a gnome fights, read from its genes.
//
// The chain decides who wins each round (the bids in p/genes). This file decides
// how that round looks: which move each gnome throws. Moves are picked from the
// genome and the clash seed with the same RNG as the rules, so every replay of a
// fight, on any screen, shows exactly the same moves.

import { Rand, type Genome, type Result, LEGS, SIZE, AGGRO, GUARD, MIMIC, CHAOS, GRIT } from "./genes";

export type Move = "charge" | "pounce" | "slam" | "warp" | "swing" | "sweep" | "rage";

export const MoveName: Record<Move, string> = {
  charge: "charge",
  pounce: "pounce",
  slam: "body slam",
  warp: "web warp",
  swing: "web swing",
  sweep: "leg sweep",
  rage: "grit rage",
};

export interface RoundMoves {
  a: Move; b: Move;
  mirrorA: boolean; mirrorB: boolean;
  /** the round's winner blocks the other's move with a shield (guard), instead of dodging it */
  shieldA: boolean; shieldB: boolean;
}

function weights(g: Genome, behind: boolean): [Move, number][] {
  const v = (i: number) => g[i] / 255;
  return [
    ["charge", 26],
    ["pounce", v(AGGRO) * 60],
    ["slam", Math.max(0, v(SIZE) - 0.35) * 90],
    ["warp", Math.max(0, v(CHAOS) - 0.45) * 160],
    ["swing", Math.max(0, v(CHAOS) - 0.3) * 80 + v(LEGS) * 18],
    ["sweep", v(LEGS) * 34],
    ["rage", behind ? v(GRIT) * 90 : 0],
  ];
}

function pick(r: Rand, w: [Move, number][]): Move {
  const total = w.reduce((s, [, x]) => s + Math.round(x), 0);
  let n = r.intn(total);
  for (const [m, x] of w) {
    n -= Math.round(x);
    if (n < 0) return m;
  }
  return "charge";
}

export function fightMoves(a: Genome, b: Genome, seed: string, res: Result): RoundMoves[] {
  const r = new Rand("moves:" + seed);
  const out: RoundMoves[] = [];
  let winsA = 0, winsB = 0;
  let lastA: Move | null = null, lastB: Move | null = null;
  for (const rd of res.rounds) {
    let ma = pick(r, weights(a, winsA < winsB));
    let mb = pick(r, weights(b, winsB < winsA));
    let mirrorA = false, mirrorB = false;
    if (lastB && r.intn(255) < a[MIMIC] * 0.6) { ma = lastB; mirrorA = true; }
    if (lastA && r.intn(255) < b[MIMIC] * 0.6) { mb = lastA; mirrorB = true; }
    const shieldA = rd.winner === 1 && r.intn(255) < a[GUARD];
    const shieldB = rd.winner === 2 && r.intn(255) < b[GUARD];
    out.push({ a: ma, b: mb, mirrorA, mirrorB, shieldA, shieldB });
    if (rd.winner === 1) winsA++;
    else if (rd.winner === 2) winsB++;
    lastA = ma; lastB = mb;
  }
  return out;
}
