// The fight, side-on, with physics.
//
// The chain has already decided every round (the bids in p/combat). This scene
// plays that result out as a real fight: two robot spiders under the dome with
// gravity, momentum, planted legs, web lines that swing like real pendulums,
// knockback and knockdowns. Each round is several exchanges; the round's winner
// lands the decisive blow, using the move its genes give it (see moves.ts).

import { parseHex, legs as legCount, SIZE, type Genome, type Result } from "./genes";
import { coreHue, coreSat } from "./spider";
import { fightMoves, MoveName, type Move } from "./moves";
import { maxEnergy, type Stats } from "./combat";
import type { GnomeView } from "./chain";

const G = 2300; // gravity, px/s²
const STEP = 1 / 120;
const WALL = 640;
const ceilY = (x: number) => 600 - (x * x) / 2400;

type Leg = { hip: number; rest: number; far: boolean; group: number; fx: number; fy: number; from: number; to: number; t: number };
type Rope = { ax: number; ay: number; L: number; reel: number };

class Fighter {
  g: GnomeView; genome: Genome; hue: number; s: number; n: number;
  x: number; y = 0; vx = 0; vy = 0; face: 1 | -1; rot = 0; spin = 0;
  state: "stand" | "air" | "swing" | "tumble" | "down" | "win" = "stand";
  crouch = 0; strike = 0; strikeTo = 0; block = 0; hurt = 0; aura = 0; alpha = 1;
  move = 0; // walking intent, -1..1
  trail: { x: number; y: number; rot: number }[] = [];
  rope: Rope | null = null;
  legs: Leg[] = [];
  constructor(g: GnomeView, x: number, face: 1 | -1) {
    this.g = g; this.genome = parseHex(g.genome); this.hue = coreHue(this.genome);
    this.s = 0.88 + (this.genome[SIZE] / 255) * 0.32;
    this.n = legCount(this.genome);
    this.x = x; this.face = face;
    const hips = [30, 16, 2, -12], rests = [128, 66, -34, -104];
    for (let i = 0; i < 8; i++) {
      const k = i % 4, far = i >= 4;
      if (far && k >= Math.floor(this.n / 2)) continue;           // fewer legs on the far side for odd counts
      const rest = rests[k] + (far ? 14 : 0);
      this.legs.push({ hip: hips[k], rest, far, group: (k + (far ? 1 : 0)) % 2, fx: x + face * rest * this.s, fy: 0, from: 0, to: 0, t: 1 });
    }
  }
  get grounded() { return this.y <= 0.5 && !this.rope && this.state !== "tumble" && this.state !== "air"; }
  get hipH() { return (60 - this.crouch * 24) * this.s; }
}

export class FightScene {
  private cv: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private w = 0; private h = 0;
  private a!: Fighter; private b!: Fighter;
  private t = 0; private acc = 0; private last = 0; private scale = 1; private freeze = 0;
  private waits: { at: number; fn: () => void }[] = [];
  private conds: { fn: () => boolean; done: () => void; until: number }[] = [];
  private sparks: { x: number; y: number; vx: number; vy: number; life: number; t: number; hot: boolean; c?: string }[] = [];
  private dust: { x: number; y: number; vx: number; vy: number; t: number; life: number }[] = [];
  private shake = 0; private flash = 0;
  private cam = { x: 0, y: 0, z: 1 };
  private banner: { text: string; sub?: string; color: string; t: number; life: number; size: number } | null = null;
  private floats: { x: number; y: number; text: string; color: string; t: number }[] = [];
  private hud: { maxA: number; maxB: number; hpA: number; hpB: number; lagA: number; lagB: number; winsA: number; winsB: number; round: number; bidA: number | null; bidB: number | null; combo: { side: 1 | 2; n: number; t: number } | null; sa: Stats; sb: Stats } | null = null;
  private running = true;
  private fade = 0; private fadeTo = 1;
  private rng: () => number = Math.random;
  private reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

  constructor(host: HTMLElement) {
    this.cv = document.createElement("canvas");
    this.cv.className = "fight-scene";
    host.appendChild(this.cv);
    this.ctx = this.cv.getContext("2d")!;
    this.resize();
  }

  private resize() {
    const dpr = Math.min(2, devicePixelRatio || 1), r = this.cv.getBoundingClientRect();
    this.w = r.width; this.h = r.height;
    this.cv.width = r.width * dpr; this.cv.height = r.height * dpr;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  // ------------------------------------------------------------------ time helpers (sim time)
  private sleep(sec: number) { return new Promise<void>((r) => this.waits.push({ at: this.t + sec, fn: r })); }
  private until(fn: () => boolean, timeout = 4) { return new Promise<void>((r) => this.conds.push({ fn, done: r, until: this.t + timeout })); }

  async play(ga: GnomeView, gb: GnomeView, seed: string, res: Result, sa: Stats, sb: Stats, onRound: (i: number) => void) {
    this.rng = mulberry(hash("fight:" + seed));
    this.a = new Fighter(ga, -260, 1);
    this.b = new Fighter(gb, 260, -1);
    const moves = fightMoves(this.a.genome, this.b.genome, seed, res);
    const maxA = maxEnergy(this.a.genome, sa), maxB = maxEnergy(this.b.genome, sb);
    this.hud = { maxA, maxB, hpA: maxA, hpB: maxB, lagA: maxA, lagB: maxB, winsA: 0, winsB: 0, round: 0, bidA: null, bidB: null, combo: null, sa, sb };
    this.cam.x = 0; this.cam.z = this.fitZoom();
    this.last = performance.now();
    requestAnimationFrame((t) => this.frame(t));
    await this.sleep(0.6);

    let winsA = 0, winsB = 0;
    for (let i = 0; i < res.rounds.length; i++) {
      const rd = res.rounds[i];
      const last = i === res.rounds.length - 1 || (rd.winner === 1 && winsA === 2) || (rd.winner === 2 && winsB === 2);
      onRound(i);
      this.hud.round = i + 1; this.hud.bidA = this.hud.bidB = null;
      if (i > 0) await this.resetMarks();
      this.say(last && i === 4 ? "FINAL ROUND" : `ROUND ${i + 1}`, "#f4f2ee", 1.0, 1);
      await this.sleep(1.05);
      this.say("FIGHT!", "#ff9f2e", 0.55, 1.25);
      await this.sleep(0.3);
      this.hud.bidA = rd.bidA; this.hud.bidB = rd.bidB;
      await this.round(rd.winner, rd.bidA + rd.bidB, moves[i], last && res.winner !== 0);
      if (rd.winner === 1) winsA++; else if (rd.winner === 2) winsB++;
      this.hud.hpA = rd.energyA; this.hud.hpB = rd.energyB; this.hud.winsA = winsA; this.hud.winsB = winsB;
      await this.sleep(last ? 0.5 : 0.9);
      if (last) break;
    }
    const wf = res.winner === 1 ? this.a : res.winner === 2 ? this.b : null;
    if (wf) {
      this.say("K.O.", "#ff6b6b", 1.2, 1.6);
      await this.sleep(1.25);
      const perfect = (res.winner === 1 ? res.winsB : res.winsA) === 0;
      wf.state = "win";
      this.say(`${wf.g.name.toUpperCase()} WINS`, "#ff9f2e", 2.4, 1.05, perfect ? "PERFECT" : `${Math.max(res.winsA, res.winsB)}-${Math.min(res.winsA, res.winsB)}`);
    } else this.say("DRAW", "#f4f2ee", 2, 1.3);
    await this.sleep(2.5);
    this.fadeTo = 0;
    await this.sleep(0.45);
    this.running = false;
    this.cv.remove();
  }

  // ------------------------------------------------------------------ choreography

  private async resetMarks() {
    for (const f of [this.a, this.b]) { f.state = "stand"; f.rot = 0; f.spin = 0; f.rope = null; f.alpha = 1; f.aura = 0; }
    const ta = -260, tb = 260;
    this.a.move = Math.sign(ta - this.a.x); this.b.move = Math.sign(tb - this.b.x);
    await this.until(() => {
      if (Math.abs(this.a.x - ta) < 14) this.a.move = 0;
      if (Math.abs(this.b.x - tb) < 14) this.b.move = 0;
      return this.a.move === 0 && this.b.move === 0;
    }, 2.2);
    this.a.move = this.b.move = 0;
    this.a.face = 1; this.b.face = -1;
  }

  private async approach(gap: number) {
    this.a.move = 1; this.b.move = -1;
    await this.until(() => this.b.x - this.a.x < gap, 3);
    this.a.move = this.b.move = 0;
  }

  private async round(winner: number, bids: number, mv: { a: Move; b: Move; mirrorA: boolean; mirrorB: boolean; shieldA: boolean; shieldB: boolean }, ko: boolean) {
    const W = winner === 1 ? this.a : winner === 2 ? this.b : null;
    const L = winner === 1 ? this.b : winner === 2 ? this.a : null;
    await this.approach(170);
    const exchanges = Math.max(2, Math.min(5, 2 + Math.floor(bids / 22)));
    for (let k = 0; k < exchanges; k++) {
      const att = k % 2 === 0 ? (L ?? this.a) : (W ?? this.b);
      const def = att === this.a ? this.b : this.a;
      const lands = W ? (att === W ? this.rng() < 0.72 : this.rng() < 0.3) : this.rng() < 0.5;
      const guard = def.genome[4] / 255;
      await this.jab(att, def, lands, !lands && this.rng() < 0.35 + guard * 0.5);
      await this.sleep(0.12 + this.rng() * 0.25);
      if (Math.abs(this.b.x - this.a.x) > 230) await this.approach(170);
    }
    if (!W || !L) {
      await this.jab(this.a, this.b, true, false);
      await this.jab(this.b, this.a, true, false);
      return;
    }
    // the loser goes for its big move and gets stopped
    const lMove = L === this.a ? mv.a : mv.b, wMove = W === this.a ? mv.a : mv.b;
    const shield = W === this.a ? mv.shieldA : mv.shieldB;
    this.callout(L, ((L === this.a ? mv.mirrorA : mv.mirrorB) ? "mirror: " : "") + MoveName[lMove], "#ffd08a");
    await this.special(L, W, lMove, false, shield);
    await this.sleep(0.35);
    this.faceEach();
    if (Math.abs(this.b.x - this.a.x) > 360) await this.approach(260);
    // the winner's answer lands
    this.callout(W, ((W === this.a ? mv.mirrorA : mv.mirrorB) ? "mirror: " : "") + MoveName[wMove], "#ff9f2e");
    if (ko && !this.reduced) this.scale = 0.32; // the final blow plays in slow motion
    await this.special(W, L, wMove, true, false, ko);
    await this.until(() => L.state === "down", 2.5);
    this.scale = 1;
    if (!ko) {
      await this.sleep(0.55);
      L.state = "stand"; L.rot = 0; L.vy = 280; L.y = 1; L.state = "air";
      await this.until(() => L.grounded, 1.5);
    }
  }

  private faceEach() {
    this.a.face = this.b.x > this.a.x ? 1 : -1;
    this.b.face = this.a.x > this.b.x ? 1 : -1;
  }

  /** a quick stab with the front legs */
  private async jab(att: Fighter, def: Fighter, lands: boolean, blocked: boolean) {
    this.faceEach();
    att.crouch = 0.5;
    await this.sleep(0.08);
    att.crouch = 0;
    att.vx += att.face * 330;
    att.strikeTo = 1;
    await this.until(() => Math.abs(def.x - att.x) < (128 + 10) * att.s || att.vx * att.face < 40, 0.5);
    const cx = (att.x + def.x) / 2, cy = 60 * att.s;
    if (blocked) {
      def.block = 1;
      this.burst(cx, cy, 14, 0.6, "#9ec5ff");
      att.vx = -att.face * 260;
      this.float(def, "block", "#9ec5ff");
    } else if (lands) {
      this.hit(att, def, 0.8);
      def.vx = att.face * 380; def.vy = 0;
      att.vx *= 0.2;
    } else {
      def.vx = -def.face * 420; def.vy = 300; def.state = "air";
      this.float(def, "dodge", "#9ec5ff");
      att.vx *= 0.3;
    }
    await this.sleep(0.16);
    att.strikeTo = 0;
  }

  private hit(att: Fighter, def: Fighter, power: number) {
    def.hurt = 1;
    const cx = (att.x + def.x) / 2, cy = def.y + 56 * def.s;
    this.burst(cx, cy, Math.round(16 + power * 22), power);
    this.shake = Math.max(this.shake, 4 + power * 9);
    this.freeze = 0.05 + power * 0.04;
    if (this.hud) {
      const side = att === this.a ? 1 : 2, c = this.hud.combo;
      this.hud.combo = c && c.side === side ? { side, n: c.n + 1, t: 1.6 } : { side, n: 1, t: 1.6 };
    }
  }

  private knockdown(att: Fighter, def: Fighter, power: number) {
    const dir = def.x > att.x ? 1 : -1;
    def.state = "tumble";
    def.rope = null;
    def.vx = dir * (520 + power * 260);
    def.vy = 560 + power * 220;
    def.spin = dir * (9 + power * 4);
    def.y = Math.max(def.y, 2);
  }

  /** a gene move. landed: it wins the round and knocks the other down */
  private async special(att: Fighter, def: Fighter, m: Move, landed: boolean, shield: boolean, ko = false) {
    this.faceEach();
    const dir = att.face;
    const power = ko ? 1.6 : 1.1;
    const land = () => { this.hit(att, def, power); this.knockdown(att, def, power); if (ko) { this.flash = 1; this.shake = 22; } };
    const counter = async () => {
      if (shield) { def.block = 1; this.burst((att.x + def.x) / 2, 70, 20, 0.8, "#9ec5ff"); this.float(def, "shield", "#9ec5ff"); att.vx = -dir * 300; att.vy = Math.max(att.vy, 200); }
      else { def.vy = 520; def.vx = -dir * 180; def.state = "air"; this.float(def, "dodge", "#9ec5ff"); }
    };
    switch (m) {
      case "swing": {
        // jump, web to the ceiling, swing down through the rival like a pendulum
        att.crouch = 0.8; await this.sleep(0.12); att.crouch = 0;
        att.state = "air"; att.vy = 900; att.vx = dir * 120;
        await this.until(() => att.vy < 120, 0.8);
        const ax = (att.x + def.x) / 2 + dir * 40, ay = ceilY(ax);
        att.rope = { ax, ay, L: Math.hypot(ax - att.x, ay - (att.y + 50)), reel: 0 };
        att.state = "swing";
        att.vx = dir * 260;
        await this.until(() => (att.x - def.x) * dir > -150 * att.s && att.y < 260, 2.2);
        att.rope = null; att.state = "air";
        // fly feet first into the rival
        const sp = Math.max(700, Math.hypot(att.vx, att.vy));
        if (landed) {
          const dx = def.x - att.x, dy = 60 - att.y, d = Math.hypot(dx, dy) || 1;
          att.vx = (dx / d) * sp; att.vy = (dy / d) * sp;
          att.strikeTo = 1;
          await this.until(() => Math.abs(def.x - att.x) < 90 * att.s, 0.6);
          land(); att.vx *= -0.25; att.vy = 300;
        } else {
          def.crouch = 1; this.float(def, "duck", "#9ec5ff");
          att.vy = Math.max(att.vy, 380);
          await this.until(() => att.grounded, 1.6);
          def.crouch = 0;
        }
        att.strikeTo = 0;
        break;
      }
      case "warp": {
        // web shot to the far wall behind the rival, reeled in hard: a zip over its head
        const wx = def.x + dir * 300, wy = Math.min(ceilY(wx) - 40, 260);
        att.rope = { ax: wx, ay: wy, L: Math.hypot(wx - att.x, wy - 60), reel: 1300 };
        att.state = "swing"; att.y = Math.max(att.y, 4);
        this.zip(att);
        await this.until(() => (att.x - def.x) * dir > 70, 1.2);
        att.rope = null; att.state = "air"; att.vx = dir * 120; att.vy = 200;
        await this.until(() => att.grounded, 1.2);
        this.faceEach();
        if (!landed) {
          def.face = att.x > def.x ? 1 : -1;
          await counter();
        } else {
          att.vx = att.face * 380; att.strikeTo = 1;
          await this.until(() => Math.abs(def.x - att.x) < 130 * att.s, 0.5);
          land();
        }
        att.strikeTo = 0;
        break;
      }
      case "pounce": {
        // a real jump: aim the arc at where the rival is standing
        att.crouch = 1; await this.sleep(0.16); att.crouch = 0;
        const T = 0.6, tx = def.x - dir * (landed ? 30 : 0);
        att.state = "air"; att.vx = (tx - att.x) / T; att.vy = (G * T) / 2;
        if (!landed) { await this.sleep(0.25); def.vx = -dir * 520; def.vy = 260; def.state = "air"; this.float(def, "dodge", "#9ec5ff"); }
        att.strikeTo = 1;
        await this.until(() => att.vy < 0 && (Math.abs(def.x - att.x) < 110 * att.s || att.y < 30), 1.2);
        if (landed) land();
        else this.dustAt(att.x, 14);
        att.strikeTo = 0;
        break;
      }
      case "slam":
      case "charge": {
        const heavy = m === "slam";
        att.crouch = heavy ? 1 : 0.6; await this.sleep(heavy ? 0.22 : 0.12); att.crouch = 0;
        att.vx = dir * (heavy ? 1050 : 820); att.strikeTo = heavy ? 0.4 : 1;
        await this.until(() => Math.abs(def.x - att.x) < 125 * att.s, 0.8);
        if (landed) { land(); att.vx *= 0.15; if (heavy) this.shake = Math.max(this.shake, 16); }
        else { await counter(); att.vx = -dir * 200; }
        att.strikeTo = 0;
        break;
      }
      case "sweep": {
        att.crouch = 1;
        att.vx = dir * 760; att.strikeTo = 0.6;
        await this.until(() => Math.abs(def.x - att.x) < 120 * att.s, 0.8);
        if (landed) { this.hit(att, def, power); def.state = "tumble"; def.vy = 420; def.vx = dir * 160; def.spin = dir * 14; if (ko) { this.flash = 1; this.shake = 22; } }
        else { def.vy = 560; def.state = "air"; this.float(def, "jump", "#9ec5ff"); }
        att.vx *= 0.2; att.crouch = 0; att.strikeTo = 0;
        break;
      }
      case "rage": {
        att.aura = 1;
        for (let k = 0; k < 4; k++) {
          att.vx = dir * 520; att.strikeTo = 1;
          await this.until(() => Math.abs(def.x - att.x) < 125 * att.s, 0.4);
          if (landed || k === 0) { if (!landed) { await counter(); break; } this.hit(att, def, 0.7); def.vx = dir * 240; }
          att.strikeTo = 0; att.vx = -dir * 120;
          await this.sleep(0.09);
        }
        if (landed) land();
        att.strikeTo = 0;
        break;
      }
    }
    if (landed) this.callout(def, "", "");
  }

  private zip(f: Fighter) {
    const tick = () => { if (f.rope) { this.burst(f.x, f.y + 50, 1, 0.2, "#dfe9ff"); setTimeout(tick, 30); } };
    tick();
  }

  // ------------------------------------------------------------------ physics

  private step(dt: number) {
    this.t += dt;
    for (const f of [this.a, this.b]) this.stepFighter(f, dt);
    // bodies don't pass through each other on the ground
    const a = this.a, b = this.b;
    const min = 96 * (a.s + b.s) / 2;
    if (a.y < 60 && b.y < 60 && a.state !== "down" && b.state !== "down" && !a.rope && !b.rope && Math.abs(a.x - b.x) < min) {
      const push = (min - Math.abs(a.x - b.x)) / 2, d = a.x < b.x ? -1 : 1;
      a.x += d * push; b.x -= d * push;
    }
    for (const p of this.sparks) { p.t += dt; p.vy -= 900 * dt; p.vx *= Math.pow(0.12, dt); p.x += p.vx * dt; p.y += p.vy * dt; if (p.y < 0) { p.y = 0; p.vy *= -0.3; } }
    this.sparks = this.sparks.filter((p) => p.t < p.life);
    for (const d of this.dust) { d.t += dt; d.x += d.vx * dt; d.y += d.vy * dt; d.vx *= Math.pow(0.2, dt); }
    this.dust = this.dust.filter((d) => d.t < d.life);
    for (const fl of this.floats) fl.t -= dt;
    this.floats = this.floats.filter((fl) => fl.t > 0);
    this.waits = this.waits.filter((w) => { if (this.t >= w.at) { w.fn(); return false; } return true; });
    this.conds = this.conds.filter((c) => { if (c.fn() || this.t >= c.until) { c.done(); return false; } return true; });
  }

  private stepFighter(f: Fighter, dt: number) {
    f.strike += (f.strikeTo - f.strike) * Math.min(1, dt * 22);
    f.block *= Math.pow(0.02, dt); f.hurt *= Math.pow(0.01, dt); f.aura *= Math.pow(0.3, dt);
    if (f.rope && f.rope.reel) {
      // reeling in: the web line drags the body straight at the anchor
      const r = f.rope, dx = r.ax - f.x, dy = r.ay - (f.y + 50), d = Math.hypot(dx, dy) || 1;
      const sp = r.reel;
      f.vx += ((dx / d) * sp - f.vx) * Math.min(1, dt * 10);
      f.vy += ((dy / d) * sp - f.vy) * Math.min(1, dt * 10);
      f.x += f.vx * dt; f.y += f.vy * dt;
      f.rot = Math.atan2(dy, Math.abs(dx)) * -0.6;
      if (f.y < 0) { f.y = 0; f.vy = Math.max(0, f.vy); }
    } else if (f.rope) {
      // a real pendulum: gravity, and a line that can't stretch
      const r = f.rope;
      f.vy -= G * dt;
      f.x += f.vx * dt; f.y += f.vy * dt;
      const bx = f.x, by = f.y + 50, dx = bx - r.ax, dy = by - r.ay, d = Math.hypot(dx, dy);
      if (d > r.L) {
        const nx = dx / d, ny = dy / d;
        f.x -= nx * (d - r.L); f.y -= ny * (d - r.L);
        const vr = f.vx * nx + f.vy * ny;
        if (vr > 0) { f.vx -= vr * nx; f.vy -= vr * ny; }
      }
      f.rot = Math.atan2(-(r.ax - f.x), r.ay - f.y) * 0.5 * -f.face;
      if (f.y < 0) { f.y = 0; f.vy = 0; }
    } else if (f.state === "air" || f.state === "tumble" || f.y > 0.5) {
      f.vy -= G * dt;
      f.x += f.vx * dt; f.y += f.vy * dt;
      if (f.state === "tumble") f.rot += f.spin * dt;
      if (f.y <= 0) {
        f.y = 0;
        this.dustAt(f.x, Math.min(18, Math.abs(f.vy) / 60));
        if (f.state === "tumble") { f.state = "down"; f.rot = Math.PI; f.vy = 0; f.vx *= 0.55; this.shake = Math.max(this.shake, 8); }
        else { f.state = f.state === "air" ? "stand" : f.state; f.vy = 0; f.vx *= 0.35; f.rot = 0; }
      }
    } else {
      // on the ground: walk or slide to a stop
      const want = f.move * 300 * (0.9 + f.s * 0.1);
      if (f.move) f.vx += (want - f.vx) * Math.min(1, dt * 7);
      else f.vx *= Math.pow(f.state === "down" ? 0.08 : 0.004, dt);
      f.x += f.vx * dt;
      if (f.state !== "down") f.rot *= Math.pow(0.001, dt);
    }
    if (f.x < -WALL) { f.x = -WALL; f.vx = Math.abs(f.vx) * 0.4; }
    if (f.x > WALL) { f.x = WALL; f.vx = -Math.abs(f.vx) * 0.4; }
    const speed = Math.hypot(f.vx, f.vy);
    if (speed > 650) f.trail.unshift({ x: f.x, y: f.y + f.hipH, rot: f.rot }); 
    if (f.trail.length > 7 || speed <= 650) f.trail.pop();
    this.stepLegs(f, dt);
  }

  private stepLegs(f: Fighter, dt: number) {
    const planted = f.grounded && f.state !== "down";
    const moving = f.legs.filter((l) => l.t < 1);
    const busy = moving.length ? moving[0].group : -1;
    for (const l of f.legs) {
      const target = f.x + f.face * l.rest * f.s * (1 - f.crouch * 0.12);
      if (!planted) { l.fx = target; l.fy = 0; l.t = 1; continue; }
      if (l.t < 1) {
        l.t = Math.min(1, l.t + dt / 0.11);
        const e = l.t < 0.5 ? 2 * l.t * l.t : 1 - Math.pow(-2 * l.t + 2, 2) / 2;
        l.fx = l.from + (l.to - l.from) * e;
        l.fy = Math.sin(l.t * Math.PI) * 20 * f.s;
        continue;
      }
      if (Math.abs(l.fx - target) > 30 * f.s && (busy === -1 || busy === l.group)) {
        l.from = l.fx; l.to = target + f.vx * 0.09; l.t = 0;
      }
    }
  }

  // ------------------------------------------------------------------ effects

  private burst(x: number, y: number, n: number, power: number, c?: string) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, v = (120 + Math.random() * 520) * power;
      this.sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.8 + 120, life: 0.25 + Math.random() * 0.5, t: 0, hot: Math.random() < 0.35, c });
    }
  }
  private dustAt(x: number, n: number) {
    for (let i = 0; i < n; i++) this.dust.push({ x: x + (Math.random() - 0.5) * 60, y: 4, vx: (Math.random() - 0.5) * 260, vy: 20 + Math.random() * 60, t: 0, life: 0.5 + Math.random() * 0.5 });
  }
  private say(text: string, color: string, life: number, size: number, sub?: string) { this.banner = { text, color, t: 0, life, size, sub }; }
  private float(f: Fighter, text: string, color: string) { if (text) this.floats.push({ x: f.x, y: f.y + 175 * f.s, text, color, t: 1 }); }
  private callout(f: Fighter, text: string, color: string) { this.float(f, text, color); }

  // ------------------------------------------------------------------ frame

  private fitZoom() {
    const d = Math.abs(this.b.x - this.a.x) + 520;
    return Math.max(0.5, Math.min(1.45, (this.w * 0.8) / (d - 140), this.h / 400));
  }

  private frame(now: number) {
    if (!this.running) return;
    if (this.cv.clientWidth !== Math.round(this.w)) this.resize();
    const real = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    this.fade += (this.fadeTo - this.fade) * Math.min(1, real * 6);
    if (this.freeze > 0) this.freeze -= real;
    else {
      this.acc += real * this.scale;
      while (this.acc >= STEP) { this.step(STEP); this.acc -= STEP; }
    }
    // camera follows the pair, pulls back when they fly
    const mid = (this.a.x + this.b.x) / 2, top = Math.max(this.a.y, this.b.y);
    const z = Math.min(this.fitZoom(), top > 150 ? (this.h * 0.8) / (top + 360) : 9);
    this.cam.x += (mid - this.cam.x) * Math.min(1, real * 4);
    this.cam.z += (z - this.cam.z) * Math.min(1, real * 3);
    this.cam.y += (Math.max(0, top - 220) * 0.4 - this.cam.y) * Math.min(1, real * 3);
    this.draw(real);
    requestAnimationFrame((t) => this.frame(t));
  }

  private sx(x: number) { return this.w / 2 + (x - this.cam.x) * this.cam.z; }
  private sy(y: number) { return this.h * 0.8 - (y - this.cam.y) * this.cam.z; }

  private draw(real: number) {
    const ctx = this.ctx, W = this.w, H = this.h;
    ctx.save();
    ctx.globalAlpha = this.fade;
    ctx.fillStyle = "#050506"; ctx.fillRect(0, 0, W, H);
    if (this.shake > 0.3) { ctx.translate((Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake); this.shake *= Math.pow(0.002, real); }
    this.drawArena();
    const order = [this.a, this.b].sort((p, q) => (p.state === "down" ? -1 : 0) - (q.state === "down" ? -1 : 0));
    for (const f of order) this.drawRope(f);
    for (const f of order) this.drawFighter(f);
    this.drawParticles();
    for (const fl of this.floats) {
      ctx.globalAlpha = Math.min(1, fl.t * 2) * this.fade;
      ctx.font = `700 ${Math.round(18 * Math.max(0.8, this.cam.z))}px Geist, sans-serif`;
      ctx.textAlign = "center"; ctx.fillStyle = fl.color;
      ctx.fillText(fl.text, this.sx(fl.x), this.sy(fl.y) - (1 - fl.t) * 20);
    }
    ctx.globalAlpha = this.fade;
    // vignette
    const vg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.75);
    vg.addColorStop(0, "rgba(0,0,0,0)"); vg.addColorStop(1, "rgba(0,0,0,0.6)");
    ctx.fillStyle = vg; ctx.fillRect(-20, -20, W + 40, H + 40);
    ctx.restore();
    if (this.flash > 0.01) { ctx.fillStyle = `rgba(255,248,235,${this.flash * 0.9 * this.fade})`; ctx.fillRect(0, 0, W, H); this.flash *= Math.pow(0.003, real); }
    ctx.save(); ctx.globalAlpha = this.fade;
    if (this.hud) this.drawHud(real);
    if (this.banner) this.drawBanner(real);
    ctx.restore();
  }

  private drawArena() {
    const ctx = this.ctx, W = this.w;
    // the dome from inside: ribs rising to the ceiling, lights at the anchors
    const fy = this.sy(0);
    const back = ctx.createLinearGradient(0, this.sy(640), 0, fy);
    back.addColorStop(0, "#0b0a09"); back.addColorStop(1, "#16120d");
    ctx.fillStyle = back; ctx.fillRect(0, 0, W, fy);
    ctx.strokeStyle = "rgba(244,242,238,0.07)"; ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = -WALL - 200; x <= WALL + 200; x += 6) { const X = this.sx(x), Y = this.sy(ceilY(x)); x === -WALL - 200 ? ctx.moveTo(X, Y) : ctx.lineTo(X, Y); }
    ctx.stroke();
    for (let x = -840; x <= 840; x += 120) {
      ctx.strokeStyle = "rgba(244,242,238,0.045)";
      ctx.beginPath(); ctx.moveTo(this.sx(x * 0.86), fy); ctx.lineTo(this.sx(x), this.sy(ceilY(x))); ctx.stroke();
      ctx.fillStyle = "rgba(255,190,110,0.45)"; ctx.beginPath(); ctx.arc(this.sx(x), this.sy(ceilY(x)), 2.5, 0, Math.PI * 2); ctx.fill();
    }
    // a band of light along the back wall, like the dome's rim
    const band = ctx.createLinearGradient(0, fy - 220 * this.cam.z, 0, fy);
    band.addColorStop(0, "rgba(255,159,46,0)"); band.addColorStop(0.75, "rgba(255,159,46,0.07)"); band.addColorStop(1, "rgba(255,190,120,0.16)");
    ctx.fillStyle = band; ctx.fillRect(0, fy - 220 * this.cam.z, W, 220 * this.cam.z);
    for (let x = -WALL; x <= WALL; x += 80) {
      ctx.fillStyle = "rgba(244,242,238,0.035)";
      ctx.fillRect(this.sx(x) + 2, fy - 120 * this.cam.z, 76 * this.cam.z - 4, 110 * this.cam.z);
    }
    // walls
    ctx.fillStyle = "rgba(244,242,238,0.05)";
    ctx.fillRect(this.sx(-WALL) - 6 * this.cam.z, this.sy(ceilY(-WALL)), 6 * this.cam.z, fy - this.sy(ceilY(-WALL)));
    ctx.fillRect(this.sx(WALL), this.sy(ceilY(WALL)), 6 * this.cam.z, fy - this.sy(ceilY(WALL)));
    // floor with a soft amber pool and perspective lines
    const floor = ctx.createLinearGradient(0, fy, 0, this.h);
    floor.addColorStop(0, "#1d1712"); floor.addColorStop(1, "#070606");
    ctx.fillStyle = floor; ctx.fillRect(0, fy, W, this.h - fy);
    const pool = ctx.createRadialGradient(this.sx(0), fy, 0, this.sx(0), fy, 560 * this.cam.z);
    pool.addColorStop(0, "rgba(255,159,46,0.16)"); pool.addColorStop(1, "rgba(255,159,46,0)");
    ctx.fillStyle = pool; ctx.fillRect(0, fy - 200, W, this.h);
    ctx.strokeStyle = "rgba(255,190,120,0.08)";
    for (let x = -1400; x <= 1400; x += 100) { ctx.beginPath(); ctx.moveTo(this.sx(x), fy); ctx.lineTo(this.sx(x * 1.9), this.h); ctx.stroke(); }
    ctx.strokeStyle = "rgba(255,190,120,0.25)"; ctx.beginPath(); ctx.moveTo(0, fy); ctx.lineTo(W, fy); ctx.stroke();
  }

  private drawRope(f: Fighter) {
    if (!f.rope) return;
    const ctx = this.ctx, r = f.rope;
    const x1 = this.sx(f.x + f.face * 30 * f.s), y1 = this.sy(f.y + 52 * f.s);
    ctx.save();
    ctx.strokeStyle = "rgba(235,242,255,0.95)"; ctx.shadowColor = "rgba(180,210,255,1)"; ctx.shadowBlur = 10;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(this.sx(r.ax), this.sy(r.ay)); ctx.stroke();
    ctx.lineWidth = 0.8; ctx.globalAlpha = 0.6;
    ctx.beginPath(); ctx.moveTo(x1 + 3, y1 + 2); ctx.lineTo(this.sx(r.ax) + 2, this.sy(r.ay) + 3); ctx.stroke();
    ctx.fillStyle = "#eef4ff"; ctx.globalAlpha = 1;
    ctx.beginPath(); ctx.arc(this.sx(r.ax), this.sy(r.ay), 4, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  private drawFighter(f: Fighter) {
    const ctx = this.ctx, z = this.cam.z, s = f.s * z;
    const bodyY = f.y + f.hipH + (f.state === "stand" ? Math.sin(this.t * 7 + f.x) * 1.5 : 0);
    const bx = this.sx(f.x), by = this.sy(bodyY);
    // shadow on the floor
    const sh = Math.max(0.15, 1 - f.y / 420);
    ctx.fillStyle = `rgba(0,0,0,${0.55 * sh})`;
    ctx.beginPath(); ctx.ellipse(bx, this.sy(0) + 4, 88 * s * sh, 12 * s * sh, 0, 0, Math.PI * 2); ctx.fill();
    // reflection of the core on the floor
    const sat = coreSat(f.hue);
    const rg = ctx.createRadialGradient(bx, this.sy(0), 0, bx, this.sy(0), 120 * s);
    rg.addColorStop(0, `hsla(${f.hue},${sat}%,58%,${0.18 * sh})`); rg.addColorStop(1, `hsla(${f.hue},${sat}%,58%,0)`);
    ctx.fillStyle = rg; ctx.fillRect(bx - 130 * s, this.sy(0) - 30 * s, 260 * s, 60 * s);

    // motion trail when something moves fast
    f.trail.forEach((p, i) => {
      if (i % 2) return;
      ctx.save();
      ctx.translate(this.sx(p.x), this.sy(p.y)); ctx.rotate(p.rot); ctx.scale(f.face * s * 1.25, s * 1.25);
      ctx.fillStyle = `hsla(${f.hue},${sat}%,60%,${0.16 * (1 - i / 7)})`;
      ctx.beginPath(); ctx.ellipse(-40, -6, 50, 34, -0.12, 0, Math.PI * 2); ctx.ellipse(14, 2, 30, 22, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    });
    const upright = f.state !== "down" && f.state !== "tumble";
    const legsInBody = !f.grounded || !upright;
    // far legs first, then body, then near legs
    for (const far of [true, false]) {
      if (!far) this.drawBody(f, bx, by, s);
      for (const l of f.legs) {
        if (l.far !== far) continue;
        this.drawLeg(f, l, bx, by, s, legsInBody);
      }
    }
    if (f.aura > 0.02) {
      const g = ctx.createRadialGradient(bx, by, 10 * s, bx, by, 130 * s);
      g.addColorStop(0, `rgba(255,60,40,${0.4 * f.aura})`); g.addColorStop(1, "rgba(255,60,40,0)");
      ctx.fillStyle = g; ctx.fillRect(bx - 140 * s, by - 140 * s, 280 * s, 280 * s);
    }
    if (f.block > 0.05) {
      ctx.save();
      ctx.strokeStyle = `rgba(158,197,255,${f.block})`; ctx.shadowColor = "#9ec5ff"; ctx.shadowBlur = 16; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(bx + f.face * 30 * s, by, 95 * s, -1.0 + (f.face < 0 ? Math.PI : 0), 1.0 + (f.face < 0 ? Math.PI : 0)); ctx.stroke();
      ctx.restore();
    }
    // name under the fighter
    ctx.font = `600 ${Math.max(10, 13 * z)}px "Geist Mono", monospace`;
    ctx.textAlign = "center"; ctx.fillStyle = "rgba(244,242,238,0.55)";
    ctx.fillText(f.g.name, bx, this.sy(0) + 26 * z);
  }

  private bodyPoint(f: Fighter, bx: number, by: number, s: number, lx: number, ly: number) {
    // local (forward, up) in body units → screen
    const c = Math.cos(f.rot), sn = Math.sin(f.rot);
    const X = lx * f.face, Y = -ly;
    return { x: bx + (X * c - Y * sn) * s, y: by + (X * sn + Y * c) * s };
  }

  private drawBody(f: Fighter, bx: number, by: number, s: number) {
    const ctx = this.ctx, sat = coreSat(f.hue);
    ctx.save();
    ctx.translate(bx, by); ctx.rotate(f.rot); ctx.scale(f.face * s * 1.25, s * 1.25);
    // abdomen
    const ab = ctx.createRadialGradient(-44, -18, 4, -40, -4, 52);
    ab.addColorStop(0, "#8e949c"); ab.addColorStop(0.35, "#3a3d43"); ab.addColorStop(1, "#141518");
    ctx.fillStyle = ab;
    ctx.beginPath(); ctx.ellipse(-40, -6, 50, 34, -0.12, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.08)"; ctx.lineWidth = 1.2;
    for (let k = 0; k < 4; k++) { ctx.beginPath(); ctx.ellipse(-40, -6, 50 - k * 9, 34 - k * 7, -0.12, -2.6, -0.6); ctx.stroke(); }
    // core
    const glow = 0.8 + Math.sin(this.t * 4 + f.x) * 0.2 + f.hurt * 0.6;
    const cg = ctx.createRadialGradient(-38, -4, 0, -38, -4, 30);
    cg.addColorStop(0, `hsla(${f.hue},${sat}%,${72 + f.hurt * 20}%,${glow})`); cg.addColorStop(0.45, `hsla(${f.hue},${sat}%,55%,${0.7 * glow})`); cg.addColorStop(1, `hsla(${f.hue},${sat}%,50%,0)`);
    ctx.globalCompositeOperation = "lighter";
    ctx.fillStyle = cg; ctx.beginPath(); ctx.arc(-38, -4, 30, 0, Math.PI * 2); ctx.fill();
    ctx.globalCompositeOperation = "source-over";
    // thorax and head
    const th = ctx.createLinearGradient(0, -24, 0, 20);
    th.addColorStop(0, "#6d727a"); th.addColorStop(0.5, "#2b2d32"); th.addColorStop(1, "#111214");
    ctx.fillStyle = th;
    ctx.beginPath(); ctx.ellipse(14, 2, 30, 22, 0.05, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(44, 4, 16, 14, 0.1, 0, Math.PI * 2); ctx.fill();
    // eyes
    ctx.fillStyle = `hsla(${f.hue},${sat}%,70%,1)`; ctx.shadowColor = `hsl(${f.hue},${sat}%,60%)`; ctx.shadowBlur = 8;
    for (const [ex, ey, r] of [[52, -2, 2.8], [47, -6, 2.2], [56, 3, 1.8]]) { ctx.beginPath(); ctx.arc(ex, ey, r, 0, Math.PI * 2); ctx.fill(); }
    ctx.shadowBlur = 0;
    // fangs
    ctx.strokeStyle = "#9aa0a8"; ctx.lineWidth = 2.4; ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(56, 10); ctx.quadraticCurveTo(64, 16, 60, 22); ctx.stroke();
    if (f.hurt > 0.05) {
      ctx.globalCompositeOperation = "lighter"; ctx.globalAlpha = f.hurt * 0.28; ctx.fillStyle = "#fff";
      ctx.beginPath(); ctx.ellipse(-40, -6, 50, 34, -0.12, 0, Math.PI * 2); ctx.ellipse(14, 2, 30, 22, 0, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  private drawLeg(f: Fighter, l: Leg, bx: number, by: number, s: number, inBody: boolean) {
    const ctx = this.ctx, z = this.cam.z;
    const hip = this.bodyPoint(f, bx, by, s, l.hip * 1.25, 4);
    let foot: { x: number; y: number };
    const front = l.rest > 60, second = l.rest > 30 && !front;
    if (f.strike > 0.02 && (front || second) && !inBody) {
      // stab: the front legs come up and drive forward at the rival
      const rest = { x: this.sx(l.fx), y: this.sy(l.fy) - (l.far ? 7 * z : 0) };
      const aim = this.bodyPoint(f, bx, by, s, front ? 150 : 110, front ? 30 : 8);
      const k = f.strike * (front ? 1 : 0.7);
      foot = { x: rest.x + (aim.x - rest.x) * k, y: rest.y + (aim.y - rest.y) * k };
    } else if (inBody) {
      // airborne or on its back: legs curl and paddle in the body frame
      const wob = Math.sin(this.t * (f.state === "down" ? 16 : 7) + l.rest) * 10;
      foot = this.bodyPoint(f, bx, by, s, l.rest * 0.72 + wob * 0.4, -54 + wob - (l.far ? 4 : 0));
    } else {
      foot = { x: this.sx(l.fx), y: this.sy(l.fy) - (l.far ? 7 * z : 0) };
    }
    const L1 = 92 * s, L2 = 104 * s;
    const knee = ikUp(hip, foot, L1, L2);
    const col = l.far ? ["#2a2c30", "#1a1b1e"] : ["#9aa0a8", "#4a4e55"];
    seg(ctx, hip, knee, 4.4 * s, 3.4 * s, col[0], col[1]);
    seg(ctx, knee, foot, 3.2 * s, 0.9 * s, col[0], col[1]);
    joint(ctx, knee, 3.6 * s, l.far);
    joint(ctx, hip, 4 * s, l.far);
  }

  private drawParticles() {
    const ctx = this.ctx;
    ctx.save(); ctx.globalCompositeOperation = "lighter"; ctx.lineCap = "round";
    for (const p of this.sparks) {
      const k = 1 - p.t / p.life;
      ctx.strokeStyle = p.c ? hexA(p.c, k) : p.hot ? `rgba(255,244,220,${k})` : `rgba(255,${130 + Math.round(70 * k)},40,${k})`;
      ctx.lineWidth = (p.hot ? 2.4 : 1.7) * Math.max(0.7, this.cam.z);
      ctx.beginPath(); ctx.moveTo(this.sx(p.x), this.sy(p.y)); ctx.lineTo(this.sx(p.x - p.vx * 0.025), this.sy(p.y - p.vy * 0.025)); ctx.stroke();
    }
    ctx.restore();
    for (const d of this.dust) {
      const k = 1 - d.t / d.life;
      ctx.fillStyle = `rgba(200,180,150,${0.18 * k})`;
      ctx.beginPath(); ctx.arc(this.sx(d.x), this.sy(d.y), (6 + d.t * 30) * this.cam.z, 0, Math.PI * 2); ctx.fill();
    }
  }

  private drawHud(dt: number) {
    const ctx = this.ctx, h = this.hud!;
    h.lagA += (h.hpA - h.lagA) * Math.min(1, dt * 1.6);
    h.lagB += (h.hpB - h.lagB) * Math.min(1, dt * 1.6);
    if (h.combo) { h.combo.t -= dt; if (h.combo.t <= 0) h.combo = null; }
    const narrow = this.w < 700, pad = narrow ? 12 : 26, mid = this.w / 2, top = narrow ? 12 : 24;
    const bw = Math.min(480, (this.w - pad * 2 - 90) / 2), bh = narrow ? 12 : 20;
    for (const side of [1, 2] as const) {
      const f = side === 1 ? this.a : this.b, max = side === 1 ? h.maxA : h.maxB;
      const hp = Math.max(0, side === 1 ? h.hpA : h.hpB), lag = Math.max(0, side === 1 ? h.lagA : h.lagB);
      const x = side === 1 ? mid - 45 - bw : mid + 45;
      const fill = (v: number, style: string | CanvasGradient) => {
        const w = (bw * v) / max; ctx.fillStyle = style;
        side === 1 ? ctx.fillRect(x + bw - w, top, w, bh) : ctx.fillRect(x, top, w, bh);
      };
      ctx.fillStyle = "rgba(10,10,12,0.9)"; ctx.fillRect(x - 3, top - 3, bw + 6, bh + 6);
      ctx.strokeStyle = "rgba(244,242,238,0.4)"; ctx.lineWidth = 1; ctx.strokeRect(x - 3.5, top - 3.5, bw + 7, bh + 7);
      fill(lag, "rgba(255,240,220,0.9)");
      const gr = ctx.createLinearGradient(0, top, 0, top + bh);
      gr.addColorStop(0, "#ffd08a"); gr.addColorStop(0.5, "#ff9f2e"); gr.addColorStop(1, "#d96a10");
      fill(hp, gr);
      const nx = side === 1 ? x : x + bw;
      ctx.textAlign = side === 1 ? "left" : "right";
      ctx.font = `800 ${narrow ? 13 : 20}px Geist, sans-serif`; ctx.fillStyle = "#f4f2ee";
      ctx.fillText(f.g.name.toUpperCase(), nx, top + bh + (narrow ? 18 : 28));
      const st = side === 1 ? h.sa : h.sb;
      ctx.font = `500 ${narrow ? 10 : 12}px "Geist Mono", monospace`; ctx.fillStyle = "rgba(244,242,238,0.6)";
      ctx.fillText(`stamina +${st.stamina}  recovery +${st.recovery}  power +${st.power}`, nx, top + bh + (narrow ? 32 : 46));
      const bid = side === 1 ? h.bidA : h.bidB;
      ctx.textAlign = side === 1 ? "right" : "left";
      ctx.font = `600 ${narrow ? 11 : 14}px "Geist Mono", monospace`; ctx.fillStyle = "rgba(244,242,238,0.85)";
      ctx.fillText(`energy ${Math.round(hp)}${bid !== null ? `   bid ${bid}` : ""}`, side === 1 ? x + bw : x, top + bh + (narrow ? 18 : 28));
      const wins = side === 1 ? h.winsA : h.winsB;
      for (let k = 0; k < 3; k++) {
        const cx = side === 1 ? x + bw - 10 - k * 24 : x + 10 + k * 24, cy = top + bh + (narrow ? 44 : 64);
        ctx.beginPath(); ctx.arc(cx, cy, 8, 0, Math.PI * 2);
        ctx.fillStyle = k < wins ? "#ff9f2e" : "rgba(244,242,238,0.08)"; ctx.fill();
        ctx.strokeStyle = "rgba(255,159,46,0.85)"; ctx.lineWidth = 1.5; ctx.stroke();
      }
      if (h.combo && h.combo.side === side && h.combo.n >= 2) {
        ctx.save(); ctx.globalAlpha = Math.min(1, h.combo.t * 2) * this.fade;
        ctx.font = `900 italic ${narrow ? 20 : 34}px Geist, sans-serif`; ctx.fillStyle = "#ff9f2e";
        ctx.textAlign = side === 1 ? "left" : "right";
        ctx.fillText(`${h.combo.n} HIT COMBO`, side === 1 ? pad : this.w - pad, this.h * 0.36);
        ctx.restore();
      }
    }
    ctx.font = `900 ${narrow ? 16 : 24}px Geist, sans-serif`; ctx.textAlign = "center"; ctx.fillStyle = "#f4f2ee";
    ctx.fillText(h.round ? `R${h.round}` : "VS", mid, top + bh - 2);
  }

  private drawBanner(dt: number) {
    const ctx = this.ctx, bn = this.banner!;
    bn.t += dt;
    if (bn.t >= bn.life) { this.banner = null; return; }
    const k = Math.min(1, bn.t / 0.16), e = 1 - Math.pow(1 - k, 3);
    const out = bn.t > bn.life - 0.2 ? (bn.life - bn.t) / 0.2 : 1;
    const size = (this.w < 700 ? 46 : 104) * bn.size;
    ctx.save();
    ctx.translate(this.w / 2, this.h * 0.42);
    ctx.scale(1 + (1 - e) * 1.8, 1 + (1 - e) * 1.8);
    ctx.globalAlpha = e * out * this.fade;
    ctx.font = `900 italic ${size}px Geist, sans-serif`;
    ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.lineJoin = "round";
    ctx.lineWidth = size * 0.12; ctx.strokeStyle = "rgba(0,0,0,0.85)"; ctx.strokeText(bn.text, 0, 0);
    ctx.shadowColor = bn.color; ctx.shadowBlur = 34; ctx.fillStyle = bn.color; ctx.fillText(bn.text, 0, 0);
    if (bn.sub) {
      ctx.shadowBlur = 0; ctx.font = `800 ${size * 0.32}px Geist, sans-serif`;
      ctx.lineWidth = size * 0.05; ctx.strokeText(bn.sub, 0, size * 0.72);
      ctx.fillStyle = "#f4f2ee"; ctx.fillText(bn.sub, 0, size * 0.72);
    }
    ctx.restore();
  }
}

// ------------------------------------------------------------------ helpers

function ikUp(a: { x: number; y: number }, b: { x: number; y: number }, l1: number, l2: number) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const d = Math.max(Math.abs(l1 - l2) + 1, Math.min(l1 + l2 - 0.5, Math.hypot(dx, dy)));
  const base = Math.atan2(dy, dx);
  const ang = Math.acos(Math.max(-1, Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d))));
  const k1 = { x: a.x + Math.cos(base - ang) * l1, y: a.y + Math.sin(base - ang) * l1 };
  const k2 = { x: a.x + Math.cos(base + ang) * l1, y: a.y + Math.sin(base + ang) * l1 };
  return k1.y < k2.y ? k1 : k2; // spider knees sit high
}

function seg(ctx: CanvasRenderingContext2D, a: { x: number; y: number }, b: { x: number; y: number }, w0: number, w1: number, c0: string, c1: string) {
  const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, nx = -dy / d, ny = dx / d;
  const g = ctx.createLinearGradient(a.x + nx * w0, a.y + ny * w0, a.x - nx * w0, a.y - ny * w0);
  g.addColorStop(0, c0); g.addColorStop(1, c1);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(a.x + nx * w0, a.y + ny * w0); ctx.lineTo(b.x + nx * w1, b.y + ny * w1);
  ctx.lineTo(b.x - nx * w1, b.y - ny * w1); ctx.lineTo(a.x - nx * w0, a.y - ny * w0);
  ctx.closePath(); ctx.fill();
}

function joint(ctx: CanvasRenderingContext2D, p: { x: number; y: number }, r: number, far: boolean) {
  ctx.fillStyle = far ? "#202125" : "#5d626a";
  ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill();
  if (!far) { ctx.fillStyle = "rgba(255,255,255,0.35)"; ctx.beginPath(); ctx.arc(p.x - r * 0.3, p.y - r * 0.3, r * 0.35, 0, Math.PI * 2); ctx.fill(); }
}

function hexA(hex: string, a: number) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

function hash(s: string) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function mulberry(a: number) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
