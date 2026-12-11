// A line-for-line port of the on-chain genes package (gno/p/genes).
// The site uses it to replay fights and preview births exactly as the chain
// computes them. genes.check.ts proves both sides agree.

export const NumGenes = 8;
export const GeneNames = ["hue", "legs", "size", "aggro", "guard", "mimic", "chaos", "grit"] as const;
export const HUE = 0, LEGS = 1, SIZE = 2, AGGRO = 3, GUARD = 4, MIMIC = 5, CHAOS = 6, GRIT = 7;

export type Genome = number[]; // 8 bytes

export const MutateOdds = 6;
export const LeapOdds = 48;
export const DriftMax = 28;
export const Rounds = 5;
export const ToWin = 3;

const idiv = (a: number, b: number) => Math.trunc(a / b);

export function hex(g: Genome): string {
  return g.map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function parseHex(s: string): Genome {
  const g: Genome = [];
  for (let i = 0; i < NumGenes; i++) g.push(parseInt(s.slice(i * 2, i * 2 + 2), 16));
  return g;
}

export const legs = (g: Genome) => 4 + idiv(g[LEGS] * 5, 256);
export const energy = (g: Genome) => 70 + idiv(g[SIZE] * 40, 255);
export const regen = (g: Genome) => 22 - idiv(g[SIZE] * 20, 255);
export const hue = (g: Genome) => idiv(g[HUE] * 360, 256);

const TEMPERS = ["Brawler", "Turtle", "Mirror", "Wildcard", "Comeback"];
export function temper(g: Genome): string {
  let best = 0, bestV = -1;
  for (let i = AGGRO; i <= GRIT; i++) {
    if (g[i] > bestV) { best = i - AGGRO; bestV = g[i]; }
  }
  return TEMPERS[best];
}

// ---------------------------------------------------------------- sha256

const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

export function sha256(msg: Uint8Array): Uint8Array {
  const len = msg.length;
  const padded = new Uint8Array(((len + 9 + 63) >> 6) << 6);
  padded.set(msg);
  padded[len] = 0x80;
  const bits = len * 8;
  const dv = new DataView(padded.buffer);
  dv.setUint32(padded.length - 4, bits >>> 0);
  dv.setUint32(padded.length - 8, Math.floor(bits / 2 ** 32));
  const h = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  const w = new Uint32Array(64);
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));
  for (let off = 0; off < padded.length; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (hh + S1 + ch + K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      hh = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    h[0] += a; h[1] += b; h[2] += c; h[3] += d; h[4] += e; h[5] += f; h[6] += g; h[7] += hh;
  }
  const out = new Uint8Array(32);
  const odv = new DataView(out.buffer);
  for (let i = 0; i < 8; i++) odv.setUint32(i * 4, h[i]);
  return out;
}

// ---------------------------------------------------------------- rand

const M64 = (1n << 64n) - 1n;

export class Rand {
  private s: bigint;
  constructor(seed: string) {
    const h = sha256(new TextEncoder().encode(seed));
    let s = 0n;
    for (let i = 0; i < 8; i++) s = (s << 8n) | BigInt(h[i]);
    if (s === 0n) s = 0x9e3779b97f4a7c15n;
    this.s = s;
  }
  next(): bigint {
    let s = this.s;
    s ^= s >> 12n;
    s = (s ^ (s << 25n)) & M64;
    s ^= s >> 27n;
    this.s = s;
    return (s * 2685821657736338717n) & M64;
  }
  intn(n: number): number {
    if (n <= 0) return 0;
    return Number(this.next() % BigInt(n));
  }
}

// ---------------------------------------------------------------- breeding

export interface Birth {
  child: Genome;
  fromA: boolean[];
  blended: boolean[];
  mutated: boolean[];
}

const clamp8 = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v);

export function breed(a: Genome, b: Genome, seed: string): Birth {
  const r = new Rand("breed:" + seed + ":" + hex(a) + ":" + hex(b));
  const out: Birth = { child: [], fromA: [], blended: [], mutated: [] };
  for (let i = 0; i < NumGenes; i++) {
    let c: number;
    let fa = false, bl = false, mu = false;
    const pick = r.intn(8);
    if (pick <= 2) { c = a[i]; fa = true; }
    else if (pick <= 5) { c = b[i]; }
    else { c = idiv(a[i] + b[i] + 1, 2); bl = true; }

    if (r.intn(LeapOdds) === 0) {
      c = r.intn(256); mu = true;
    } else if (r.intn(MutateOdds) === 0) {
      let d = r.intn(DriftMax * 2 + 1) - DriftMax;
      if (d === 0) d = 1;
      c = clamp8(c + d); mu = true;
    }
    out.child.push(c); out.fromA.push(fa); out.blended.push(bl); out.mutated.push(mu);
  }
  return out;
}

export function random(seed: string): Genome {
  const r = new Rand("founder:" + seed);
  const g: Genome = [];
  for (let i = 0; i < NumGenes; i++) g.push(r.intn(256));
  return g;
}

// ---------------------------------------------------------------- clash

export interface Round {
  bidA: number; bidB: number;
  energyA: number; energyB: number;
  winner: 0 | 1 | 2;
  byLegs: boolean;
}

export interface Result {
  rounds: Round[];
  winsA: number; winsB: number;
  winner: 0 | 1 | 2;
}

function refill(e: number, g: Genome) {
  e += regen(g);
  return e > energy(g) ? energy(g) : e;
}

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

export function clash(a: Genome, b: Genome, seed: string): Result {
  const r = new Rand("clash:" + seed + ":" + hex(a) + ":" + hex(b));
  let ea = energy(a), eb = energy(b);
  let lastA = -1, lastB = -1;
  const res: Result = { rounds: [], winsA: 0, winsB: 0, winner: 0 };
  for (let round = 0; round < Rounds; round++) {
    if (res.winsA >= ToWin || res.winsB >= ToWin) break;
    const left = Rounds - round;
    const bidA = bid(a, ea, left, res.winsA - res.winsB, lastB, r);
    const bidB = bid(b, eb, left, res.winsB - res.winsA, lastA, r);
    ea -= bidA; eb -= bidB;
    if (round < Rounds - 1) { ea = refill(ea, a); eb = refill(eb, b); }
    const rd: Round = { bidA, bidB, energyA: ea, energyB: eb, winner: 0, byLegs: false };
    if (bidA > bidB) rd.winner = 1;
    else if (bidB > bidA) rd.winner = 2;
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
