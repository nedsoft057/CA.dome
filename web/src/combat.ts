// Line-for-line port of p/combat: genes plus what a gnome earned by fighting.
// With zero stats this is exactly clash() from genes.ts.
import { type Genome, type Result, type Round, Rand, hex, energy, regen, legs, AGGRO, GUARD, GRIT, MIMIC, CHAOS, Rounds, ToWin } from "./genes.ts";

export interface Stats { stamina: number; recovery: number; power: number }
export const ZERO: Stats = { stamina: 0, recovery: 0, power: 0 };
export const MaxStamina = 40, MaxRecovery = 10, MaxPower = 12;
const idiv = (a: number, b: number) => Math.trunc(a / b);

export function statsFor(fights: number, wins: number): Stats {
  return { stamina: Math.min(MaxStamina, fights * 2), recovery: Math.min(MaxRecovery, idiv(fights, 3)), power: Math.min(MaxPower, wins) };
}

export const maxEnergy = (g: Genome, s: Stats) => energy(g) + s.stamina;

function bid(g: Genome, en: number, roundsLeft: number, lead: number, rivalLast: number, r: Rand): number {
  if (en <= 0) return 0;
  const share = idiv(en, roundsLeft);
  let b = idiv(share * (50 + idiv(g[AGGRO] * 170, 255)), 100);
  if (lead > 0) b = idiv(b * (100 - idiv(g[GUARD] * 60, 255)), 100);
  else if (lead < 0) b = idiv(b * (100 + idiv(g[GRIT] * 90, 255)), 100);
  if (rivalLast >= 0) {
    const m = g[MIMIC];
    b = idiv(b * (255 - m) + (rivalLast + 1) * m, 255);
  }
  const span = idiv(b * g[CHAOS], 255);
  if (span > 0) b += r.intn(span * 2 + 1) - span;
  if (roundsLeft === 1) b = en;
  if (b < 1) b = 1;
  if (b > en) b = en;
  return b;
}

export function clashWith(a: Genome, b: Genome, sa: Stats, sb: Stats, seed: string): Result {
  const r = new Rand("clash:" + seed + ":" + hex(a) + ":" + hex(b));
  const maxA = maxEnergy(a, sa), maxB = maxEnergy(b, sb);
  let ea = maxA, eb = maxB, lastA = -1, lastB = -1;
  const res: Result = { rounds: [], winsA: 0, winsB: 0, winner: 0 };
  for (let round = 0; round < Rounds; round++) {
    if (res.winsA >= ToWin || res.winsB >= ToWin) break;
    const left = Rounds - round;
    const bidA = bid(a, ea, left, res.winsA - res.winsB, lastB, r);
    const bidB = bid(b, eb, left, res.winsB - res.winsA, lastA, r);
    ea -= bidA; eb -= bidB;
    if (round < Rounds - 1) {
      ea = Math.min(maxA, ea + regen(a) + sa.recovery);
      eb = Math.min(maxB, eb + regen(b) + sb.recovery);
    }
    const hitA = bidA + sa.power, hitB = bidB + sb.power;
    const rd: Round = { bidA, bidB, energyA: ea, energyB: eb, winner: 0, byLegs: false };
    if (hitA > hitB) rd.winner = 1;
    else if (hitB > hitA) rd.winner = 2;
    else if (bidA > 0 && legs(a) > legs(b)) { rd.winner = 1; rd.byLegs = true; }
    else if (bidA > 0 && legs(b) > legs(a)) { rd.winner = 2; rd.byLegs = true; }
    if (rd.winner === 1) res.winsA++;
    else if (rd.winner === 2) res.winsB++;
    res.rounds.push(rd);
    lastA = bidA; lastB = bidB;
  }
  res.winner = res.winsA > res.winsB ? 1 : res.winsB > res.winsA ? 2 : 0;
  return res;
}
