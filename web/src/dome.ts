// The dome: the arena floor where every hatched gnome walks as itself.
// Each landmark is a real part of the system:
//   clash ring    where fights from the arena are replayed
//   breeding pad  where two parents meet when a birth ticket is issued
//   hatchery      one pod per unclaimed ticket (an egg waiting for its realm)
//   p/genes seal  the immutable rulebook every gnome is bound by
import { Spider, coreHue, coreSat } from "./spider";
import { parseHex, type Result } from "./genes";
import { clashWith, maxEnergy, ZERO, type Stats } from "./combat";
import { fightMoves, MoveName, type Move } from "./moves";
import type { GnomeView } from "./chain";

interface Egg { id: number; slot: number; hue: number; wobble: number; crack: number }
interface Float { x: number; y: number; text: string; color: string; t: number; size?: number }
interface Mote { x: number; y: number; vx: number; vy: number; a: number }

const POD_SLOTS = 6;

export class Dome {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  w = 0;
  h = 0;
  spiders = new Map<number, Spider>();
  eggs = new Map<number, Egg>();
  floats: Float[] = [];
  private tweens: { sp: Spider; x0: number; y0: number; x1: number; y1: number; t: number; d: number; ease: (k: number) => number; key?: "strike" | "z" | "alpha" }[] = [];
  private webs: { from: Spider | { x: number; y: number }; fz?: boolean; x: number; y: number; t: number; life: number }[] = [];
  private shields: { sp: Spider; angle: number; t: number; life: number }[] = [];
  private swingT: { sp: Spider; ax: number; ay: number; r: number; a0: number; a1: number; t: number; d: number; zPeak: number } | null = null;
  private sparks: { x: number; y: number; vx: number; vy: number; t: number; life: number; hot: boolean }[] = [];
  private shake = 0;
  private timeScale = 1;
  private flash = 0;
  private cam = { z: 1, to: 1 };
  private banner: { text: string; sub?: string; color: string; t: number; life: number; size: number } | null = null;
  private hud: {
    a: GnomeView; b: GnomeView; sa: Stats; sb: Stats; maxA: number; maxB: number;
    hpA: number; hpB: number; lagA: number; lagB: number; winsA: number; winsB: number;
    round: number; bidA: number | null; bidB: number | null; combo: { side: 1 | 2; n: number; t: number } | null; show: number;
  } | null = null;
  private impact: { x: number; y: number; t: number } | null = null;
  tags = new Map<number, { name: string; rating: number; mine: boolean }>();
  selected = -1;
  onSelect: (id: number) => void = () => {};
  private fighting: { a: Spider; b: Spider } | null = null;
  private pairing: [Spider, Spider] | null = null;
  private last = performance.now();
  private motes: Mote[] = [];
  private reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d")!;
    this.resize();
    new ResizeObserver(() => this.resize()).observe(canvas);
    canvas.addEventListener("click", (e) => {
      const r = canvas.getBoundingClientRect();
      const x = e.clientX - r.left, y = e.clientY - r.top;
      for (const sp of this.spiders.values()) if (sp.hit(x, y)) return this.select(sp.id, true);
      this.select(-1, true);
    });
    for (let i = 0; i < 46; i++) this.motes.push({ x: Math.random(), y: Math.random(), vx: (Math.random() - 0.5) * 0.004, vy: -0.002 - Math.random() * 0.004, a: Math.random() });
    requestAnimationFrame((t) => this.frame(t));
  }

  resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const r = this.canvas.getBoundingClientRect();
    this.w = r.width;
    this.h = r.height;
    this.canvas.width = r.width * dpr;
    this.canvas.height = r.height * dpr;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  private get narrow() { return this.w < 700; }

  /** Floor of the dome: an ellipse the spiders stay inside. */
  private floor() {
    return this.narrow
      ? { cx: this.w / 2, cy: this.h * 0.53, rx: this.w * 0.46, ry: this.h * 0.4 }
      : { cx: this.w / 2, cy: this.h * 0.55, rx: this.w * 0.43, ry: this.h * 0.39 };
  }

  // landmark positions -------------------------------------------------------
  private ring() { const f = this.floor(); return { x: f.cx, y: f.cy + f.ry * 0.04, r: Math.min(f.rx, f.ry) * 0.46 }; }
  private pad() { const f = this.floor(); return this.narrow ? { x: f.cx + f.rx * 0.42, y: f.cy - f.ry * 0.66 } : { x: f.cx + f.rx * 0.7, y: f.cy - f.ry * 0.28 }; }
  private seal() { const f = this.floor(); return this.narrow ? { x: f.cx - f.rx * 0.42, y: f.cy - f.ry * 0.66 } : { x: f.cx - f.rx * 0.7, y: f.cy - f.ry * 0.28 }; }
  private hatchery() { const f = this.floor(); return { x: f.cx, y: f.cy + f.ry * (this.narrow ? 0.8 : 0.78) }; }
  private podPos(slot: number) {
    const h = this.hatchery(), gap = this.narrow ? 30 : 40;
    return { x: h.x + (slot - (POD_SLOTS - 1) / 2) * gap, y: h.y };
  }

  private zones() {
    const s = this.seal(), p = this.pad(), h = this.hatchery(), k = this.narrow ? 0.75 : 1;
    return [
      { x: s.x, y: s.y + 8, rx: 70 * k, ry: 50 * k },
      { x: p.x, y: p.y + 8, rx: 80 * k, ry: 50 * k },
      { x: h.x, y: h.y, rx: (this.narrow ? 110 : 150), ry: 44 * k },
    ];
  }

  private randomSpot() {
    const f = this.floor();
    const a = Math.random() * Math.PI * 2, r = 0.3 + Math.sqrt(Math.random()) * 0.45;
    return { x: f.cx + Math.cos(a) * f.rx * r, y: f.cy + Math.sin(a) * f.ry * r };
  }

  sync(gnomes: GnomeView[], me = "") {
    const scale = this.w < 600 ? 0.4 : this.w < 1000 ? 0.62 : 0.72;
    const seen = new Set<number>();
    this.tags.clear();
    for (const g of gnomes) {
      seen.add(g.id);
      this.tags.set(g.id, { name: g.name, rating: g.rating, mine: !!me && g.owner === me });
      if (g.alive) {
        if (this.eggs.has(g.id)) {
          const egg = this.eggs.get(g.id)!;
          this.eggs.delete(g.id);
          const p = this.podPos(egg.slot);
          this.spawn(g, p.x, p.y - 30, scale, true);
        } else if (!this.spiders.has(g.id)) {
          const p = this.randomSpot();
          this.spawn(g, p.x, p.y, scale, false);
        }
      } else if (!this.eggs.has(g.id)) {
        const used = new Set([...this.eggs.values()].map((e) => e.slot));
        let slot = 0;
        while (used.has(slot) && slot < POD_SLOTS - 1) slot++;
        this.eggs.set(g.id, { id: g.id, slot, hue: coreHue(parseHex(g.genome)), wobble: Math.random() * 10, crack: 0 });
      }
    }
    for (const id of [...this.spiders.keys()]) if (!seen.has(id)) this.spiders.delete(id);
  }

  private spawn(g: GnomeView, x: number, y: number, scale: number, hatched: boolean) {
    const sp = new Spider(g.id, parseHex(g.genome), x, y, scale);
    if (hatched) {
      sp.alpha = 0;
      sp.heading = -Math.PI / 2;
      this.floats.push({ x, y: y - 50, text: `${g.name} hatched`, color: "#ff9f2e", t: 2.6 });
    }
    this.spiders.set(g.id, sp);
  }

  select(id: number, fromClick = false) {
    this.selected = id;
    for (const sp of this.spiders.values()) sp.selected = sp.id === id;
    if (fromClick) this.onSelect(id);
  }

  /** Walks a pair into the clash ring and replays their fight round by round. */
  private move(sp: Spider, x: number, y: number, ms: number, ease: (k: number) => number = easeOut) {
    this.tweens = this.tweens.filter((w) => !(w.sp === sp && !w.key));
    this.tweens.push({ sp, x0: sp.x, y0: sp.y, x1: x, y1: y, t: 0, d: Math.max(1, ms) / 1000, ease });
  }

  private raise(sp: Spider, to: number, ms: number) { this.prop(sp, "strike", to, ms); }

  private prop(sp: Spider, key: "strike" | "z" | "alpha", to: number, ms: number, ease: (k: number) => number = easeOut) {
    this.tweens = this.tweens.filter((w) => !(w.sp === sp && w.key === key));
    this.tweens.push({ sp, x0: sp[key], y0: 0, x1: to, y1: 0, t: 0, d: Math.max(1, ms) / 1000, ease, key });
  }

  private callout(sp: Spider, text: string, color = "#ffd08a") {
    let y = sp.y + 92 * (sp.scale / 1.4);
    // don't print on top of a label that is still showing
    while (this.floats.some((f) => Math.abs(f.x - sp.x) < 130 && Math.abs(f.y - y) < 20 && f.t > 0.2)) y += 24;
    this.floats.push({ x: sp.x, y, text, color, t: 1.1, size: 17 });
  }

  /** waits in animation time, so slow motion slows the choreography too */
  private aw(ms: number) { return wait(ms / this.timeScale); }

  private say(text: string, color = "#f4f2ee", life = 0.9, size = 1, sub?: string) {
    this.banner = { text, color, t: 0, life, size, sub };
  }

  private combo(side: 1 | 2) {
    if (!this.hud) return;
    const c = this.hud.combo;
    this.hud.combo = c && c.side === side ? { side, n: c.n + 1, t: 1.4 } : { side, n: 1, t: 1.4 };
  }

  /** one gnome throws its move at the other. landed: it wins the round. */
  private async attack(att: Spider, def: Spider, move: Move, landed: boolean, shield: boolean, power: number, ring: { x: number; y: number; r: number }) {
    const s = this.reduced ? 0.4 : 1;
    const dir = def.x > att.x ? 1 : -1;
    const contact = { x: def.x - dir * 40 * def.scale, y: def.y };
    const defend = async () => {
      if (landed) return;
      if (shield) {
        this.shields.push({ sp: def, angle: dir > 0 ? Math.PI : 0, t: 0, life: 0.55 });
        this.burst(def.x - dir * 34 * def.scale, def.y - 4, 18, power * 0.7);
        this.callout(def, "shield", "#9ec5ff");
      } else {
        const side = def.y > ring.y ? -1 : 1;
        this.move(def, def.x, def.y + side * 46, 140 * s);
        this.callout(def, "dodge", "#9ec5ff");
        await this.aw(160 * s);
      }
    };
    const hit = (big = 1) => {
      if (!landed) return;
      def.hurt = 1;
      this.combo(att === this.fighting?.a ? 1 : 2);
      this.burst((att.x + def.x) / 2, (att.y + def.y) / 2 - 6, Math.round(20 + power * 20 * big), power * big);
    };
    att.heading = Math.atan2(def.y - att.y, def.x - att.x);
    switch (move) {
      case "pounce": {
        this.raise(att, 1, 200);
        this.move(att, contact.x + dir * 18, contact.y, 420 * s, (k) => k);
        this.prop(att, "z", 70, 210 * s, easeOut);
        await this.aw(210 * s);
        if (!landed) defend();
        this.prop(att, "z", 0, 210 * s, easeIn);
        await this.aw(215 * s);
        hit(1.2);
        break;
      }
      case "slam": {
        this.move(att, att.x - dir * 30, att.y, 260 * s);
        await this.aw(270 * s);
        this.move(att, contact.x, contact.y, 220 * s, easeIn);
        await this.aw(140 * s);
        await defend();
        await this.aw(80 * s);
        hit(1.5);
        if (landed) this.shake = Math.max(this.shake, 14);
        break;
      }
      case "warp": {
        // a web shot behind the rival, a flicker, and the attacker is there
        const behind = { x: def.x + dir * 78 * def.scale, y: def.y + (att.y < def.y ? -10 : 10) };
        this.webs.push({ from: att, x: behind.x, y: behind.y, t: 0, life: 0.35 });
        await this.aw(160 * s);
        this.shimmer(att.x, att.y);
        this.prop(att, "alpha", 0, 90);
        await this.aw(110 * s);
        att.x = behind.x; att.y = behind.y;
        att.heading = Math.atan2(def.y - att.y, def.x - att.x);
        this.shimmer(att.x, att.y);
        this.prop(att, "alpha", 1, 120);
        await this.aw(120 * s);
        if (!landed) {
          // the rival turns in time
          def.heading = Math.atan2(att.y - def.y, att.x - def.x);
          await defend();
        }
        att.lunge = 26; this.raise(att, 1, 80);
        await this.aw(90 * s);
        hit(1.2);
        if (landed) def.heading += dir * 0.6;
        break;
      }
      case "swing": {
        // shoot a web to the top of the dome and swing through like a pendulum
        const ax = (att.x + def.x) / 2, ay = ring.y - ring.r * 1.55;
        const r = Math.hypot(att.x - ax, att.y - ay);
        const a0 = Math.atan2(att.y - ay, att.x - ax);
        const through = { x: def.x + dir * 60, y: def.y };
        const a1 = Math.atan2(through.y - ay, through.x - ax);
        this.webs.push({ from: att, x: ax, y: ay, t: 0, life: 1.0, fz: true });
        await this.aw(120 * s);
        this.raise(att, 1, 200);
        this.swingT = { sp: att, ax, ay, r, a0, a1, t: 0, d: 0.62 * s, zPeak: 58 };
        await this.aw(330 * s);
        if (!landed) await defend();
        hit(1.3);
        await this.aw(300 * s);
        this.swingT = null;
        att.z = 0;
        break;
      }
      case "sweep": {
        this.move(att, contact.x + dir * 6, contact.y + 8, 200 * s, easeIn);
        this.raise(att, 0.4, 120);
        await this.aw(140 * s);
        await defend();
        await this.aw(60 * s);
        hit(1);
        if (landed) { def.heading += dir * 0.9; this.prop(def, "z", 18, 120); await this.aw(130 * s); this.prop(def, "z", 0, 160, easeIn); }
        break;
      }
      case "rage": {
        att.aura = 1;
        for (let j = 0; j < 3; j++) {
          this.move(att, contact.x, contact.y, 110 * s, easeIn);
          att.lunge = 18; this.raise(att, 1, 60);
          await this.aw(120 * s);
          if (j === 0) await defend();
          if (landed) { def.hurt = 1; this.combo(att === this.fighting?.a ? 1 : 2); this.burst(contact.x + dir * 20, contact.y - 4, 12, power * 0.8); }
          att.aura = 1;
          this.move(att, contact.x - dir * 26, contact.y, 90 * s);
          await this.aw(95 * s);
        }
        hit(1);
        break;
      }
      default: {
        this.raise(att, 0.6, 200);
        this.move(att, att.x - dir * 22, att.y, 220 * s);
        await this.aw(230 * s);
        this.raise(att, 1, 150);
        this.move(att, contact.x, contact.y, 160 * s, easeIn);
        await this.aw(130 * s);
        await defend();
        await this.aw(40 * s);
        hit(1);
      }
    }
  }

  private shimmer(x: number, y: number) {
    for (let i = 0; i < 26; i++) {
      const a = Math.random() * Math.PI * 2, v = 40 + Math.random() * 120;
      this.sparks.push({ x: x + Math.cos(a) * 20, y: y + Math.sin(a) * 12, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.6, t: 0, life: 0.35 + Math.random() * 0.3, hot: true });
    }
  }

  private burst(x: number, y: number, n: number, power: number) {
    if (this.reduced) n = Math.min(n, 6);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, v = (60 + Math.random() * 260) * power;
      this.sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.7 - 30, t: 0, life: 0.25 + Math.random() * 0.45, hot: Math.random() < 0.35 });
    }
    this.impact = { x, y, t: 0.18 };
    this.shake = Math.max(this.shake, this.reduced ? 0 : 3 + power * 7);
  }

  async playFight(a: GnomeView, b: GnomeView, seed: string, onRound: (i: number, res: Result) => void, statsA: Stats = ZERO, statsB: Stats = ZERO): Promise<Result> {
    const ga = parseHex(a.genome), gb = parseHex(b.genome);
    const res = clashWith(ga, gb, statsA, statsB, seed);
    const sa = this.spiders.get(a.id), sb = this.spiders.get(b.id);
    if (!sa || !sb || this.fighting) return res;
    this.fighting = { a: sa, b: sb };
    const scaleA = sa.scale, scaleB = sb.scale;
    const ring = this.ring();
    const gap = ring.r * 0.62;
    sa.target = { x: ring.x - gap, y: ring.y };
    sb.target = { x: ring.x + gap, y: ring.y };
    for (const sp of this.spiders.values()) if (sp !== sa && sp !== sb) sp.alpha = 0.16;
    this.cam.to = this.reduced ? 1 : 1.32;
    for (let i = 0; i < 24; i++) {
      await wait(this.reduced ? 10 : 80);
      if (Math.hypot(sa.x - sa.target.x, sa.y - sa.target.y) < 6 && Math.hypot(sb.x - sb.target!.x, sb.y - sb.target!.y) < 6) break;
    }
    sa.x = sa.target.x; sa.y = sa.target.y;
    sb.x = sb.target!.x; sb.y = sb.target!.y;
    sa.pose = sb.pose = "crouch";
    sa.scale = scaleA * 1.3; sb.scale = scaleB * 1.3;
    sa.heading = 0;
    sb.heading = Math.PI;
    const maxA = maxEnergy(ga, statsA), maxB = maxEnergy(gb, statsB);
    this.hud = { a, b, sa: statsA, sb: statsB, maxA, maxB, hpA: maxA, hpB: maxB, lagA: maxA, lagB: maxB, winsA: 0, winsB: 0, round: 0, bidA: null, bidB: null, combo: null, show: 0 };
    await this.aw(500);

    const homeA = { x: sa.x, y: sa.y }, homeB = { x: sb.x, y: sb.y };
    const reachA = 40 * sa.scale, reachB = 40 * sb.scale;
    const slow = this.reduced ? 0.4 : 1;
    const moves = fightMoves(ga, gb, seed, res);
    let winsA = 0, winsB = 0;
    for (let i = 0; i < res.rounds.length; i++) {
      const rd = res.rounds[i];
      const last = i === res.rounds.length - 1 || (rd.winner === 1 && winsA === 2) || (rd.winner === 2 && winsB === 2);
      onRound(i, res);
      const hud = this.hud!;
      hud.round = i + 1; hud.bidA = hud.bidB = null; hud.combo = null;
      this.say(last && i === 4 ? "FINAL ROUND" : `ROUND ${i + 1}`, "#f4f2ee", 0.95, 1);
      await this.aw(1000 * slow);
      this.say("FIGHT!", "#ff9f2e", 0.6, 1.25);
      await this.aw(380 * slow);
      hud.bidA = rd.bidA; hud.bidB = rd.bidB;
      const power = Math.min(1.6, 0.45 + (rd.bidA + rd.bidB) / 60);
      const mv = moves[i];
      const winSp = rd.winner === 1 ? sa : rd.winner === 2 ? sb : null;
      const loseSp = rd.winner === 1 ? sb : rd.winner === 2 ? sa : null;
      if (winSp && loseSp) {
        const wMove = winSp === sa ? mv.a : mv.b, lMove = winSp === sa ? mv.b : mv.a;
        const wMirror = winSp === sa ? mv.mirrorA : mv.mirrorB, lMirror = winSp === sa ? mv.mirrorB : mv.mirrorA;
        const shield = winSp === sa ? mv.shieldA : mv.shieldB;
        this.callout(loseSp, (lMirror ? "mirror: " : "") + MoveName[lMove]);
        await this.attack(loseSp, winSp, lMove, false, shield, power, ring);
        await this.aw(260 * slow);
        this.callout(winSp, (wMirror ? "mirror: " : "") + MoveName[wMove], "#ff9f2e");
        const ko = last && res.winner !== 0;
        if (ko && !this.reduced) this.timeScale = 0.3; // the final blow lands in slow motion
        await this.attack(winSp, loseSp, wMove, true, false, power, ring);
        if (ko) { this.flash = 1; this.shake = Math.max(this.shake, 18); }
        const dir = loseSp === sa ? -1 : 1;
        const home = loseSp === sa ? homeA : homeB;
        loseSp.hurt = 1;
        this.raise(loseSp, 0, 120);
        this.move(loseSp, home.x + dir * (last ? 80 : 30), home.y + (last ? 12 : 0), (last ? 700 : 380) * slow, easeOutBack);
        if (rd.byLegs) this.floats.push({ x: ring.x, y: ring.y + ring.r * 0.75, text: "tie, more legs wins", color: "#f4f2ee", t: 1.4 });
      } else {
        this.callout(sa, MoveName[mv.a]); this.callout(sb, MoveName[mv.b]);
        this.move(sa, ring.x - reachA, ring.y, 170 * slow, easeIn);
        this.move(sb, ring.x + reachB, ring.y, 170 * slow, easeIn);
        await this.aw(175 * slow);
        this.burst(ring.x, ring.y, 24, power);
        this.move(sa, homeA.x - 20, homeA.y, 320 * slow, easeOutBack);
        this.move(sb, homeB.x + 20, homeB.y, 320 * slow, easeOutBack);
      }
      if (rd.winner === 1) winsA++; else if (rd.winner === 2) winsB++;
      hud.hpA = rd.energyA; hud.hpB = rd.energyB; hud.winsA = winsA; hud.winsB = winsB;
      await this.aw((last ? 700 : 700) * slow);
      if (last) break;
      this.raise(sa, 0.15, 300); this.raise(sb, 0.15, 300);
      sa.z = sb.z = 0; sa.alpha = sb.alpha = 1;
      this.move(sa, homeA.x, homeA.y, 460 * slow);
      this.move(sb, homeB.x, homeB.y, 460 * slow);
      await this.aw(480 * slow);
      sa.heading = 0; sb.heading = Math.PI;
      await this.aw(160 * slow);
    }
    this.timeScale = 1;
    this.raise(sa, 0, 300); this.raise(sb, 0, 300);
    const winner = res.winner === 1 ? sa : res.winner === 2 ? sb : null;
    const loser = res.winner === 1 ? sb : res.winner === 2 ? sa : null;
    const wv = res.winner === 1 ? a : res.winner === 2 ? b : null;
    if (loser) { loser.pose = "flip"; loser.poseT = 2.4; }
    if (wv) {
      this.say("K.O.", "#ff6b6b", 1.1, 1.6);
      await wait(1150);
      const perfect = (res.winner === 1 ? res.winsB : res.winsA) === 0;
      this.say(`${wv.name.toUpperCase()} WINS`, "#ff9f2e", 2.2, 1.05, perfect ? "PERFECT" : `${Math.max(res.winsA, res.winsB)}-${Math.min(res.winsA, res.winsB)}`);
      if (winner) { winner.pose = "dance"; winner.poseT = 1.8; }
    } else {
      this.say("DRAW", "#f4f2ee", 1.8, 1.3);
    }
    onRound(res.rounds.length, res);
    await wait(2300);
    this.hud = null;
    this.cam.to = 1;
    sa.scale = scaleA; sb.scale = scaleB;
    for (const sp of this.spiders.values()) { sp.alpha = 1; sp.pose = "walk"; sp.target = null; }
    this.fighting = null;
    return res;
  }

  /** Two parents meet on the breeding pad. */
  async courtship(a: number, b: number) {
    const sa = this.spiders.get(a), sb = this.spiders.get(b);
    if (!sa || !sb) return;
    const p = this.pad();
    sa.target = { x: p.x - 34, y: p.y };
    sb.target = { x: p.x + 34, y: p.y };
    this.pairing = [sa, sb];
    await wait(this.reduced ? 200 : 1900);
    this.floats.push({ x: p.x, y: p.y - 50, text: "birth ticket issued", color: "#ff9f2e", t: 2 });
    await wait(700);
    sa.target = sb.target = null;
    this.pairing = null;
  }

  // ---------------------------------------------------------------- frame

  private frame(t: number) {
    const rdt = Math.min(0.05, (t - this.last) / 1000);
    const dt = rdt * this.timeScale;
    this.last = t;
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.w, this.h);
    for (const w of this.tweens) {
      w.t = Math.min(w.d, w.t + dt);
      const k = w.ease(w.t / w.d);
      if (w.key) w.sp[w.key] = w.x0 + (w.x1 - w.x0) * k;
      else { w.sp.x = w.x0 + (w.x1 - w.x0) * k; w.sp.y = w.y0 + (w.y1 - w.y0) * k; }
    }
    this.tweens = this.tweens.filter((w) => w.t < w.d);
    if (this.swingT) {
      const sw = this.swingT;
      sw.t = Math.min(sw.d, sw.t + dt);
      const k = sw.t / sw.d, e = k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      let da = sw.a1 - sw.a0;
      while (da > Math.PI) da -= Math.PI * 2;
      while (da < -Math.PI) da += Math.PI * 2;
      const a = sw.a0 + da * e;
      // the arc is drawn in the floor plane but pulled toward the ring so it stays low and readable
      sw.sp.x = sw.ax + Math.cos(a) * sw.r;
      sw.sp.y = sw.ay + Math.sin(a) * sw.r * 0.55 + sw.r * 0.45 * Math.sin(sw.a0);
      sw.sp.z = Math.sin(Math.PI * k) * sw.zPeak;
    }
    ctx.save();
    this.cam.z += (this.cam.to - this.cam.z) * Math.min(1, rdt * 3);
    if (Math.abs(this.cam.z - 1) > 0.002) {
      const rg = this.ring();
      ctx.translate(rg.x, rg.y);
      ctx.scale(this.cam.z, this.cam.z);
      ctx.translate(-rg.x, -rg.y);
    }
    if (this.shake > 0.2) ctx.translate((Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake);
    this.shake *= Math.pow(0.0005, dt);
    this.drawFloor(t);
    this.drawSeal(t);
    this.drawPad(t);
    this.drawRing(t);
    this.drawHatchery(t);

    const f = this.floor();
    const list = [...this.spiders.values()];
    for (const sp of list) {
      if (sp.alpha < 1 && !this.fighting) sp.alpha = Math.min(1, sp.alpha + dt * 1.2);
      if (!sp.target) {
        const nx = (sp.x - f.cx) / f.rx, ny = (sp.y - f.cy) / f.ry;
        const d = nx * nx + ny * ny;
        if (d > 0.6) {
          const back = Math.atan2(f.cy - sp.y, f.cx - sp.x);
          let da = back - sp.heading;
          while (da > Math.PI) da -= Math.PI * 2;
          while (da < -Math.PI) da += Math.PI * 2;
          sp.heading += da * Math.min(1, dt * (d > 0.85 ? 6 : 2));
        }
        // keep clear of the landmarks unless sent there
        for (const z of this.zones()) {
          const dx = (sp.x - z.x) / z.rx, dy = (sp.y - z.y) / z.ry, dd = Math.hypot(dx, dy);
          if (dd < 1 && dd > 0) { sp.x += (dx / dd) * (1 - dd) * z.rx * dt * 3; sp.y += (dy / dd) * (1 - dd) * z.ry * dt * 3; }
        }
        for (const o of list) {
          if (o === sp) continue;
          const dx = sp.x - o.x, dy = sp.y - o.y, dd = Math.hypot(dx, dy);
          const room = 120 * sp.scale;
          if (dd < room && dd > 0) { sp.x += (dx / dd) * (room - dd) * dt * 2; sp.y += (dy / dd) * (room - dd) * dt * 2; }
        }
      }
      if (sp.pose === "dance" && sp.poseT > 0) sp.heading += dt * 9;
      sp.update(this.reduced ? dt * 0.4 : dt, t);
    }
    list.sort((p, q) => p.y - q.y).forEach((sp) => sp.draw(ctx));
    this.drawTags();
    this.drawWebs(dt);
    this.drawSparks(dt);
    ctx.restore();
    if (this.fighting) this.drawVignette();
    if (this.flash > 0.01) { ctx.fillStyle = `rgba(255,248,235,${this.flash * 0.85})`; ctx.fillRect(0, 0, this.w, this.h); this.flash *= Math.pow(0.002, rdt); }
    if (this.hud) this.drawHud(rdt);
    if (this.banner) this.drawBanner(rdt);
    this.drawMotes(dt);
    this.drawFloats(dt);
    requestAnimationFrame((tt) => this.frame(tt));
  }

  // ---------------------------------------------------------------- scenery

  private label(text: string, x: number, y: number, a = 0.34, align: CanvasTextAlign = "center") {
    const ctx = this.ctx;
    ctx.save();
    ctx.font = `500 ${this.narrow ? 10 : 11}px "Geist Mono", monospace`;
    ctx.textAlign = align;
    ctx.fillStyle = `rgba(244,242,238,${a})`;
    ctx.fillText(text, x, y);
    ctx.restore();
  }

  private drawFloor(t: number) {
    const ctx = this.ctx, f = this.floor();
    const g = ctx.createRadialGradient(f.cx, f.cy - f.ry * 0.2, 0, f.cx, f.cy, f.rx * 1.1);
    g.addColorStop(0, "rgba(255,255,255,0.075)");
    g.addColorStop(0.55, "rgba(255,255,255,0.025)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, this.w, this.h);

    // floor plates: a faint machined grid, clipped to the dome
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(f.cx, f.cy, f.rx, f.ry, 0, 0, Math.PI * 2);
    ctx.clip();
    ctx.strokeStyle = "rgba(244,242,238,0.035)";
    ctx.lineWidth = 1;
    const step = this.narrow ? 36 : 48;
    for (let x = f.cx % step; x < this.w; x += step) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, this.h); ctx.stroke(); }
    for (let y = f.cy % step; y < this.h; y += step) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(this.w, y); ctx.stroke(); }
    ctx.restore();

    // rim with tick marks, like the bezel of an instrument
    ctx.save();
    ctx.strokeStyle = "rgba(244,242,238,0.12)";
    ctx.beginPath();
    ctx.ellipse(f.cx, f.cy, f.rx, f.ry, 0, 0, Math.PI * 2);
    ctx.stroke();
    const n = 120, spin = this.reduced ? 0 : t * 0.00002;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + spin, big = i % 10 === 0;
      const c = Math.cos(a), s = Math.sin(a);
      ctx.strokeStyle = `rgba(244,242,238,${big ? 0.28 : 0.1})`;
      ctx.beginPath();
      ctx.moveTo(f.cx + c * f.rx, f.cy + s * f.ry);
      ctx.lineTo(f.cx + c * (f.rx + (big ? 10 : 5)), f.cy + s * (f.ry + (big ? 10 : 5)));
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawRing(t: number) {
    const ctx = this.ctx, r = this.ring(), live = !!this.fighting;
    ctx.save();
    ctx.translate(r.x, r.y);
    ctx.scale(1, 0.62);
    const plate = ctx.createRadialGradient(0, 0, r.r * 0.2, 0, 0, r.r);
    plate.addColorStop(0, live ? "rgba(255,159,46,0.09)" : "rgba(244,242,238,0.035)");
    plate.addColorStop(1, "rgba(244,242,238,0.01)");
    ctx.fillStyle = plate;
    ctx.beginPath(); ctx.arc(0, 0, r.r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = live ? "rgba(255,159,46,0.45)" : "rgba(244,242,238,0.14)";
    ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(0, 0, r.r, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = "rgba(244,242,238,0.07)";
    ctx.beginPath(); ctx.arc(0, 0, r.r * 0.72, 0, Math.PI * 2); ctx.stroke();
    // centre line and the two starting marks
    ctx.setLineDash([3, 6]);
    ctx.beginPath(); ctx.moveTo(0, -r.r); ctx.lineTo(0, r.r); ctx.stroke();
    ctx.setLineDash([]);
    for (const sx of [-1, 1]) {
      ctx.beginPath(); ctx.arc(sx * r.r * 0.62, 0, 6, 0, Math.PI * 2); ctx.stroke();
    }
    // five round markers along the rim
    for (let i = 0; i < 5; i++) {
      const a = -Math.PI / 2 - 0.5 + i * 0.25;
      ctx.fillStyle = live ? "rgba(255,159,46,0.6)" : "rgba(244,242,238,0.18)";
      ctx.beginPath(); ctx.arc(Math.cos(a) * r.r, Math.sin(a) * r.r, 2.4, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
    this.label("clash ring", r.x, r.y + r.r * 0.62 + 18, live ? 0.6 : 0.3);
    void t;
  }

  private drawPad(t: number) {
    const ctx = this.ctx, p = this.pad(), on = !!this.pairing;
    const R = this.narrow ? 26 : 34;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.scale(1, 0.62);
    ctx.strokeStyle = on ? "rgba(255,159,46,0.55)" : "rgba(244,242,238,0.14)";
    ctx.lineWidth = 1.2;
    for (const sx of [-1, 1]) { ctx.beginPath(); ctx.arc(sx * R * 0.55, 0, R, 0, Math.PI * 2); ctx.stroke(); }
    // the overlap, where a ticket is struck
    const pulse = on ? 0.35 + Math.sin(t * 0.008) * 0.2 : 0.06;
    ctx.fillStyle = `rgba(255,159,46,${pulse})`;
    ctx.beginPath();
    ctx.ellipse(0, 0, R * 0.42, R * 0.82, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    this.label("breeding pad", p.x, p.y + R * 0.62 + 20, on ? 0.6 : 0.3);
  }

  private drawSeal(t: number) {
    const ctx = this.ctx, s = this.seal();
    const R = this.narrow ? 24 : 32;
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.scale(1, 0.62);
    const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, R * 1.8);
    glow.addColorStop(0, "rgba(255,159,46,0.12)");
    glow.addColorStop(1, "rgba(255,159,46,0)");
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(0, 0, R * 1.8, 0, Math.PI * 2); ctx.fill();
    // octagonal seal plate
    ctx.strokeStyle = "rgba(244,242,238,0.22)";
    ctx.fillStyle = "rgba(20,20,22,0.9)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      const x = Math.cos(a) * R, y = Math.sin(a) * R;
      i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    }
    ctx.closePath(); ctx.fill(); ctx.stroke();
    // eight bolts, one per gene, that never turn
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      ctx.fillStyle = "rgba(244,242,238,0.35)";
      ctx.beginPath(); ctx.arc(Math.cos(a) * R * 0.72, Math.sin(a) * R * 0.72, 1.8, 0, Math.PI * 2); ctx.fill();
    }
    const core = 0.55 + Math.sin(t * 0.002) * 0.15;
    ctx.fillStyle = `rgba(255,159,46,${core})`;
    ctx.beginPath(); ctx.arc(0, 0, R * 0.22, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    this.label("p/genes, sealed", s.x, s.y + R * 0.62 + 20, 0.38);
  }

  private drawHatchery(t: number) {
    const ctx = this.ctx, h = this.hatchery();
    const gap = this.narrow ? 30 : 40, w = gap * POD_SLOTS + 14, hh = this.narrow ? 34 : 42;
    ctx.save();
    ctx.fillStyle = "rgba(14,14,15,0.85)";
    ctx.strokeStyle = "rgba(244,242,238,0.12)";
    roundRect(ctx, h.x - w / 2, h.y - hh / 2, w, hh, hh / 2);
    ctx.fill(); ctx.stroke();
    for (let i = 0; i < POD_SLOTS; i++) {
      const p = this.podPos(i);
      ctx.strokeStyle = "rgba(244,242,238,0.1)";
      ctx.beginPath(); ctx.ellipse(p.x, p.y, gap * 0.3, hh * 0.34, 0, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.restore();
    for (const egg of this.eggs.values()) this.drawEgg(egg, t);
    const waiting = this.eggs.size;
    this.label(waiting ? `hatchery, ${waiting} waiting for a realm` : "hatchery, empty", h.x, h.y + hh / 2 + 18, 0.3);
  }

  private drawEgg(e: Egg, t: number) {
    const ctx = this.ctx, p = this.podPos(e.slot);
    const s = this.narrow ? 0.75 : 1;
    const wob = this.reduced ? 0 : Math.sin(t * 0.006 + e.wobble) * 0.1;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(wob);
    const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, 26 * s);
    halo.addColorStop(0, `hsla(${e.hue}, ${coreSat(e.hue)}%, 58%, ${0.28 + Math.sin(t * 0.004 + e.wobble) * 0.1})`);
    halo.addColorStop(1, `hsla(${e.hue}, ${coreSat(e.hue)}%, 58%, 0)`);
    ctx.fillStyle = halo;
    ctx.fillRect(-26 * s, -26 * s, 52 * s, 52 * s);
    const g = ctx.createRadialGradient(-3 * s, -5 * s, 1, 0, 0, 14 * s);
    g.addColorStop(0, "#6a6f78");
    g.addColorStop(1, "#121316");
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.ellipse(0, 0, 9 * s, 12 * s, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = `hsla(${e.hue}, ${coreSat(e.hue)}%, 64%, 0.95)`;
    ctx.beginPath(); ctx.ellipse(0, 1 * s, 2.6 * s, 3.6 * s, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  private drawTags() {
    const ctx = this.ctx;
    for (const sp of this.spiders.values()) {
      const tag = this.tags.get(sp.id);
      if (!tag) continue;
      if (this.narrow && !sp.selected && !tag.mine) continue;
      const a = sp.alpha * (sp.selected ? 0.95 : tag.mine ? 0.75 : 0.42);
      const y = sp.y + 54 * sp.scale + 10;
      ctx.save();
      ctx.globalAlpha = a;
      ctx.textAlign = "center";
      ctx.font = `500 ${this.narrow ? 10 : 11.5}px Geist, sans-serif`;
      ctx.fillStyle = tag.mine ? "#ff9f2e" : "#f4f2ee";
      ctx.fillText(tag.name, sp.x, y);
      ctx.font = `400 ${this.narrow ? 9 : 10}px "Geist Mono", monospace`;
      ctx.fillStyle = "rgba(244,242,238,0.6)";
      ctx.fillText(String(tag.rating), sp.x, y + 13);
      ctx.restore();
    }
  }

  private drawVignette() {
    const ctx = this.ctx;
    const g = ctx.createRadialGradient(this.w / 2, this.h / 2, Math.min(this.w, this.h) * 0.3, this.w / 2, this.h / 2, Math.max(this.w, this.h) * 0.7);
    g.addColorStop(0, "rgba(0,0,0,0)");
    g.addColorStop(1, "rgba(0,0,0,0.55)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, this.w, this.h);
  }

  private drawHud(dt: number) {
    const ctx = this.ctx, h = this.hud!;
    h.show = Math.min(1, h.show + dt * 3);
    h.lagA += (h.hpA - h.lagA) * Math.min(1, dt * 1.6);
    h.lagB += (h.hpB - h.lagB) * Math.min(1, dt * 1.6);
    if (h.combo) { h.combo.t -= dt; if (h.combo.t <= 0) h.combo = null; }
    const pad = this.narrow ? 12 : 26, mid = this.w / 2, top = (this.narrow ? 12 : 22) - (1 - h.show) * 40;
    const bw = Math.min(460, (this.w - pad * 2 - 90) / 2), bh = this.narrow ? 12 : 18;
    ctx.save();
    ctx.globalAlpha = h.show;
    const bar = (side: 1 | 2) => {
      const g = side === 1 ? h.a : h.b, max = side === 1 ? h.maxA : h.maxB;
      const hp = Math.max(0, side === 1 ? h.hpA : h.hpB), lag = Math.max(0, side === 1 ? h.lagA : h.lagB);
      const x = side === 1 ? mid - 45 - bw : mid + 45;
      const fill = (v: number, color: string) => {
        const w = (bw * v) / max;
        ctx.fillStyle = color;
        if (side === 1) ctx.fillRect(x + bw - w, top, w, bh); else ctx.fillRect(x, top, w, bh);
      };
      ctx.fillStyle = "rgba(10,10,12,0.85)"; ctx.fillRect(x - 3, top - 3, bw + 6, bh + 6);
      ctx.strokeStyle = "rgba(244,242,238,0.35)"; ctx.lineWidth = 1; ctx.strokeRect(x - 3.5, top - 3.5, bw + 7, bh + 7);
      fill(lag, "rgba(255,240,220,0.9)");
      const grad = ctx.createLinearGradient(0, top, 0, top + bh);
      grad.addColorStop(0, "#ffd08a"); grad.addColorStop(0.5, "#ff9f2e"); grad.addColorStop(1, "#d96a10");
      fill(hp, grad as unknown as string);
      // name, earned stats, bid
      ctx.font = `700 ${this.narrow ? 13 : 18}px Geist, sans-serif`;
      ctx.textAlign = side === 1 ? "left" : "right";
      ctx.fillStyle = "#f4f2ee";
      const nx = side === 1 ? x : x + bw;
      ctx.fillText(g.name.toUpperCase(), nx, top + bh + (this.narrow ? 18 : 26));
      const st = side === 1 ? h.sa : h.sb;
      ctx.font = `500 ${this.narrow ? 10 : 12}px "Geist Mono", monospace`;
      ctx.fillStyle = "rgba(244,242,238,0.6)";
      ctx.fillText(`stamina +${st.stamina}  recovery +${st.recovery}  power +${st.power}`, nx, top + bh + (this.narrow ? 32 : 44));
      const bid = side === 1 ? h.bidA : h.bidB;
      ctx.font = `600 ${this.narrow ? 11 : 13}px "Geist Mono", monospace`;
      ctx.fillStyle = "rgba(244,242,238,0.85)";
      ctx.textAlign = side === 1 ? "right" : "left";
      ctx.fillText(`${Math.max(0, Math.round(hp))}${bid !== null ? `  bid ${bid}` : ""}`, side === 1 ? x + bw : x, top + bh + (this.narrow ? 18 : 26));
      // round medallions
      const wins = side === 1 ? h.winsA : h.winsB;
      for (let k = 0; k < 3; k++) {
        const cx = side === 1 ? x + bw - 10 - k * 22 : x + 10 + k * 22, cy = top + bh + (this.narrow ? 42 : 60);
        ctx.beginPath(); ctx.arc(cx, cy, 7, 0, Math.PI * 2);
        ctx.fillStyle = k < wins ? "#ff9f2e" : "rgba(244,242,238,0.08)"; ctx.fill();
        ctx.strokeStyle = "rgba(255,159,46,0.8)"; ctx.lineWidth = 1.5; ctx.stroke();
      }
      // combo counter
      if (h.combo && h.combo.side === side && h.combo.n >= 2) {
        ctx.save();
        ctx.globalAlpha = Math.min(1, h.combo.t * 2) * h.show;
        ctx.font = `800 italic ${this.narrow ? 18 : 30}px Geist, sans-serif`;
        ctx.fillStyle = "#ff9f2e"; ctx.textAlign = side === 1 ? "left" : "right";
        ctx.fillText(`${h.combo.n} HIT COMBO`, side === 1 ? pad : this.w - pad, this.h * 0.42);
        ctx.restore();
      }
    };
    bar(1); bar(2);
    // round badge
    ctx.font = `800 ${this.narrow ? 16 : 22}px Geist, sans-serif`;
    ctx.textAlign = "center"; ctx.fillStyle = "#f4f2ee";
    ctx.fillText(h.round ? `R${h.round}` : "VS", mid, top + bh - 1);
    ctx.restore();
  }

  private drawBanner(dt: number) {
    const ctx = this.ctx, bn = this.banner!;
    bn.t += dt;
    if (bn.t >= bn.life) { this.banner = null; return; }
    const k = Math.min(1, bn.t / 0.16), e = 1 - Math.pow(1 - k, 3);
    const out = bn.t > bn.life - 0.2 ? (bn.life - bn.t) / 0.2 : 1;
    const sc = 1 + (1 - e) * 1.8;
    const size = (this.narrow ? 44 : 92) * bn.size;
    ctx.save();
    ctx.translate(this.w / 2, this.h * 0.47);
    ctx.scale(sc, sc);
    ctx.globalAlpha = e * out;
    ctx.font = `900 italic ${size}px Geist, sans-serif`;
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    ctx.lineWidth = size * 0.12; ctx.strokeStyle = "rgba(0,0,0,0.8)"; ctx.strokeText(bn.text, 0, 0);
    ctx.shadowColor = bn.color; ctx.shadowBlur = 30;
    ctx.fillStyle = bn.color; ctx.fillText(bn.text, 0, 0);
    if (bn.sub) {
      ctx.shadowBlur = 0;
      ctx.font = `800 ${size * 0.32}px Geist, sans-serif`;
      ctx.lineWidth = size * 0.05; ctx.strokeText(bn.sub, 0, size * 0.72);
      ctx.fillStyle = "#f4f2ee"; ctx.fillText(bn.sub, 0, size * 0.72);
    }
    ctx.restore();
  }

  private drawWebs(dt: number) {
    const ctx = this.ctx;
    this.webs = this.webs.filter((w) => (w.t += dt) < w.life);
    for (const w of this.webs) {
      const k = 1 - w.t / w.life;
      const fx = w.from.x, fy = w.from.y - (w.from instanceof Spider ? w.from.z : 0);
      const shoot = Math.min(1, w.t / 0.12);
      const tx = fx + (w.x - fx) * shoot, ty = fy + (w.y - fy) * shoot;
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.strokeStyle = `rgba(230,240,255,${0.85 * k})`;
      ctx.shadowColor = "rgba(180,210,255,0.9)"; ctx.shadowBlur = 8;
      ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(fx, fy);
      ctx.quadraticCurveTo((fx + tx) / 2, (fy + ty) / 2 + 10 * (1 - shoot), tx, ty); ctx.stroke();
      ctx.lineWidth = 0.6;
      ctx.beginPath(); ctx.moveTo(fx + 3, fy + 2); ctx.lineTo(tx + 2, ty + 3); ctx.stroke();
      if (shoot >= 1) { ctx.fillStyle = `rgba(230,240,255,${k})`; ctx.beginPath(); ctx.arc(w.x, w.y, 3, 0, Math.PI * 2); ctx.fill(); }
      ctx.restore();
    }
    this.shields = this.shields.filter((sh) => (sh.t += dt) < sh.life);
    for (const sh of this.shields) {
      const k = 1 - sh.t / sh.life, sp = sh.sp, r = 62 * sp.scale;
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.translate(sp.x, sp.y - sp.z);
      ctx.strokeStyle = `rgba(158,197,255,${0.9 * k})`; ctx.shadowColor = "rgba(158,197,255,1)"; ctx.shadowBlur = 14;
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(0, 0, r, sh.angle - 1.0, sh.angle + 1.0); ctx.stroke();
      ctx.lineWidth = 1;
      for (let i = -3; i <= 3; i++) {
        const a = sh.angle + i * 0.3;
        ctx.beginPath(); ctx.moveTo(Math.cos(a) * r * 0.82, Math.sin(a) * r * 0.82); ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); ctx.stroke();
      }
      ctx.fillStyle = `rgba(158,197,255,${0.12 * k})`;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, r, sh.angle - 1.0, sh.angle + 1.0); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
  }

  private drawSparks(dt: number) {
    const ctx = this.ctx;
    if (this.impact) {
      const im = this.impact;
      im.t -= dt;
      if (im.t <= 0) this.impact = null;
      else {
        const k = im.t / 0.18, r = 70 * (1.4 - k);
        const g = ctx.createRadialGradient(im.x, im.y, 0, im.x, im.y, r);
        g.addColorStop(0, `rgba(255,236,200,${0.85 * k})`);
        g.addColorStop(0.35, `rgba(255,159,46,${0.45 * k})`);
        g.addColorStop(1, "rgba(255,159,46,0)");
        ctx.save(); ctx.globalCompositeOperation = "lighter"; ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(im.x, im.y, r, 0, Math.PI * 2); ctx.fill(); ctx.restore();
      }
    }
    if (!this.sparks.length) return;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.lineCap = "round";
    this.sparks = this.sparks.filter((p) => (p.t += dt) < p.life);
    for (const p of this.sparks) {
      const k = 1 - p.t / p.life;
      p.vx *= Math.pow(0.08, dt); p.vy = p.vy * Math.pow(0.08, dt) + 260 * dt;
      const x0 = p.x, y0 = p.y;
      p.x += p.vx * dt; p.y += p.vy * dt;
      ctx.strokeStyle = p.hot ? `rgba(255,244,220,${k})` : `rgba(255,${140 + Math.round(60 * k)},40,${k})`;
      ctx.lineWidth = p.hot ? 2.2 : 1.6;
      ctx.beginPath(); ctx.moveTo(x0 - p.vx * 0.03, y0 - p.vy * 0.03); ctx.lineTo(p.x, p.y); ctx.stroke();
    }
    ctx.restore();
  }

  private drawMotes(dt: number) {
    if (this.reduced) return;
    const ctx = this.ctx, f = this.floor();
    for (const m of this.motes) {
      m.x += m.vx * dt; m.y += m.vy * dt; m.a += dt * 0.3;
      if (m.y < 0) { m.y = 1; m.x = Math.random(); }
      const x = f.cx + (m.x - 0.5) * f.rx * 1.6, y = m.y * this.h;
      ctx.fillStyle = `rgba(255,214,160,${0.06 + Math.abs(Math.sin(m.a)) * 0.14})`;
      ctx.fillRect(x, y, 1.4, 1.4);
    }
  }

  private drawFloats(dt: number) {
    const ctx = this.ctx;
    this.floats = this.floats.filter((fl) => (fl.t -= dt) > 0);
    for (const fl of this.floats) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, fl.t * 2);
      ctx.font = `600 ${fl.size || 13}px Geist, sans-serif`;
      ctx.textAlign = "center";
      ctx.fillStyle = fl.color;
      ctx.fillText(fl.text, fl.x, fl.y - (1.4 - fl.t) * 14);
      ctx.restore();
    }
  }
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const easeOut = (k: number) => 1 - Math.pow(1 - k, 3);
const easeIn = (k: number) => k * k * k;
const easeOutBack = (k: number) => { const c = 1.6; return 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2); };
