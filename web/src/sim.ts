// A local dome that follows the exact on-chain rules (same genes code, same
// arena checks). It runs when the arena is not configured or unreachable, so
// the page always has something alive in it.
import { breed, clash, hex, legs, energy, hue, temper, random, parseHex } from "./genes";
import type { ClashView, GnomeView, Stats } from "./chain";

export const SIM_ME = "g1you000000000000000000000000000000000000";
const FOUNDER_OWNER = "g1founders0000000000000000000000000000000";
const NAMES = ["Ember", "Moss", "Tide", "Quill", "Sable", "Fennel", "Nettle", "Brine", "Wisp", "Cinder", "Thistle", "Loam", "Rook", "Dew", "Flint", "Marrow", "Saffron", "Bramble", "Kettle", "Pip"];

export class SimArena {
  gnomes: GnomeView[] = [];
  clashes: ClashView[] = [];
  height = 1000;
  clashSeq = 0;
  readonly breedFee = 100_000;
  readonly breedCooldown = 20;
  readonly clashCooldown = 3;

  constructor() {
    const founders = ["ca6f286de64a5c55", "3d711a91a9e298b7", "f7a9147b6cc219bb", "33737516b74b215b", "792981214cf8d0a6", hex(random("sim5"))];
    founders.forEach((g, i) => this.ticket(NAMES[i], parseHex(g), 0, -1, -1, FOUNDER_OWNER, true));
    // Let the dome live for a while before the visitor arrives.
    for (let round = 0; round < 110; round++) {
      this.height += 4;
      const alive = this.gnomes.filter((g) => g.alive);
      const a = alive[(round * 7) % alive.length];
      let b = alive[(round * 3 + 1) % alive.length];
      if (a.id === b.id) b = alive[(round * 3 + 2) % alive.length];
      this.clash(a.id, b.id, a.owner);
      if (round % 9 === 8 && this.gnomes.length < 16) {
        const ranked = alive.filter((g) => g.wins > 0 && this.canBreed(g)).sort((x, y) => y.rating - x.rating);
        if (ranked.length >= 2) {
          const k = (round / 9) | 0;
          const pa = ranked[k % ranked.length], pb = ranked[(k * 2 + 1) % ranked.length];
          if (pa.id === pb.id) continue;
          const kid = this.breed(pa.id, pb.id, NAMES[this.gnomes.length % NAMES.length], FOUNDER_OWNER);
          this.claim(kid);
        }
      }
    }
  }

  private ticket(name: string, g: number[], gen: number, a: number, b: number, owner: string, alive = false, birth?: ReturnType<typeof breed>) {
    const id = this.gnomes.length;
    const view: GnomeView = {
      id, name, genome: hex(g), temper: temper(g), legs: legs(g), energy: energy(g), hue: hue(g), gen,
      parentA: a, parentB: b,
      fromA: (birth?.fromA || Array(8).fill(false)).map(Number),
      blended: (birth?.blended || Array(8).fill(false)).map(Number),
      mutated: (birth?.mutated || Array(8).fill(false)).map(Number),
      owner, path: `gno.land/r/${owner}/gnome${id}`, alive, rating: 1000, wins: 0, losses: 0, draws: 0,
      children: 0, earned: 0, ticketAt: this.height, bornAt: alive ? this.height : 0, lastClash: 0, lastBreed: 0,
    };
    this.gnomes.push(view);
    return id;
  }

  canBreed(g: GnomeView) {
    return g.lastBreed === 0 || this.height - g.lastBreed >= this.breedCooldown;
  }

  breed(a: number, b: number, name: string, by = SIM_ME): number {
    const pa = this.gnomes[a], pb = this.gnomes[b];
    if (a === b) throw new Error("A gnome cannot breed with itself");
    for (const p of [pa, pb]) {
      if (!p.alive) throw new Error(`${p.name} has not hatched yet`);
      if (p.wins === 0) throw new Error(`${p.name} has not won a fight yet`);
      if (!this.canBreed(p)) throw new Error(`${p.name} is resting after breeding`);
    }
    const seed = `${this.height}:${this.gnomes.length}:${by}`;
    const birth = breed(parseHex(pa.genome), parseHex(pb.genome), seed);
    const id = this.ticket(name || `gnome${this.gnomes.length}`, birth.child, Math.max(pa.gen, pb.gen) + 1, a, b, by, false, birth);
    pa.lastBreed = pb.lastBreed = this.height;
    pa.earned += this.breedFee / 2;
    pb.earned += this.breedFee / 2;
    this.height += 1;
    return id;
  }

  claim(id: number) {
    const g = this.gnomes[id];
    g.alive = true;
    g.bornAt = this.height;
    if (g.parentA >= 0) {
      this.gnomes[g.parentA].children++;
      this.gnomes[g.parentB].children++;
    }
    this.height += 1;
  }

  clash(a: number, b: number, by = SIM_ME): number {
    const ga = this.gnomes[a], gb = this.gnomes[b];
    if (a === b) throw new Error("A gnome cannot fight itself");
    if (ga.owner !== by) throw new Error("You do not own this gnome");
    if (!ga.alive || !gb.alive) throw new Error("Both gnomes must be hatched");
    if (ga.lastClash && this.height - ga.lastClash < this.clashCooldown) throw new Error(`${ga.name} is catching its breath`);
    this.clashSeq++;
    const seed = `${this.height}:${this.clashSeq}`;
    const res = clash(parseHex(ga.genome), parseHex(gb.genome), seed);
    const rec: ClashView = { id: this.clashSeq, a, b, seed, winner: -1, deltaA: 0, deltaB: 0, height: this.height, viaRealm: false };
    const swing = (w: number, l: number) => Math.max(4, Math.min(32, 16 + Math.trunc((l - w) / 25)));
    if (res.winner === 1) {
      rec.winner = a; rec.deltaA = swing(ga.rating, gb.rating); rec.deltaB = -rec.deltaA; ga.wins++; gb.losses++;
    } else if (res.winner === 2) {
      rec.winner = b; rec.deltaB = swing(gb.rating, ga.rating); rec.deltaA = -rec.deltaB; gb.wins++; ga.losses++;
    } else {
      ga.draws++; gb.draws++;
    }
    ga.rating = Math.max(100, ga.rating + rec.deltaA);
    gb.rating = Math.max(100, gb.rating + rec.deltaB);
    ga.lastClash = this.height;
    this.clashes.push(rec);
    this.height += 1;
    return rec.id;
  }

  /** Give the visitor a gnome of their own so every button can be tried. */
  adopt(): number {
    const mine = this.gnomes.find((g) => g.owner === SIM_ME);
    if (mine) return mine.id;
    const id = this.ticket("Pip", random("visitor" + Date.now()), 0, -1, -1, SIM_ME, true);
    return id;
  }

  stats(): Stats {
    return {
      gnomes: this.gnomes.length,
      alive: this.gnomes.filter((g) => g.alive).length,
      generations: Math.max(...this.gnomes.map((g) => g.gen)) + 1,
      clashes: this.clashSeq,
      breedFee: this.breedFee,
      breedCooldown: this.breedCooldown,
      clashCooldown: this.clashCooldown,
      admin: FOUNDER_OWNER,
    };
  }
}
