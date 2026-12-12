// The dome: the arena floor where every hatched gnome walks as itself.
// Each landmark is a real part of the system:
//   clash ring    where fights from the arena are replayed
//   breeding pad  where two parents meet when a birth ticket is issued
//   hatchery      one pod per unclaimed ticket (an egg waiting for its realm)
//   p/genes seal  the immutable rulebook every gnome is bound by
import { Spider, coreHue, coreSat } from "./spider";
import { parseHex, clash as replay, energy, type Result } from "./genes";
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
  private tweens: { sp: Spider; x0: number; y0: number; x1: number; y1: number; t: number; d: number; ease: (k: number) => number; key?: "strike" }[] = [];
  private sparks: { x: number; y: number; vx: number; vy: number; t: number; life: number; hot: boolean }[] = [];
  private shake = 0;
  private impact: { x: number; y: number; t: number } | null = null;
  tags = new Map<number, { name: string; rating: number; mine: boolean }>();
  selected = -1;
  onSelect: (id: number) => void = () => {};
  private fighting: { a: Spider; b: Spider } | null = null;
  private pairing: [Spider, Spider] | null = null;
  private rings: { a: number; b: number; maxA: number; maxB: number } | null = null;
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

  private raise(sp: Spider, to: number, ms: number) {
    this.tweens = this.tweens.filter((w) => !(w.sp === sp && w.key === "strike"));
    this.tweens.push({ sp, x0: sp.strike, y0: 0, x1: to, y1: 0, t: 0, d: Math.max(1, ms) / 1000, ease: easeOut, key: "strike" });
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

  async playFight(a: GnomeView, b: GnomeView, seed: string, onRound: (i: number, res: Result) => void): Promise<Result> {
    const res = replay(parseHex(a.genome), parseHex(b.genome), seed);
    const sa = this.spiders.get(a.id), sb = this.spiders.get(b.id);
    if (!sa || !sb || this.fighting) return res;
    this.fighting = { a: sa, b: sb };
    const scaleA = sa.scale, scaleB = sb.scale;
    const ring = this.ring();
    const gap = ring.r * 0.62;
    sa.target = { x: ring.x - gap, y: ring.y };
    sb.target = { x: ring.x + gap, y: ring.y };
    for (const sp of this.spiders.values()) if (sp !== sa && sp !== sb) sp.alpha = 0.22;
    for (let i = 0; i < 24; i++) {
      await wait(this.reduced ? 10 : 80);
      if (Math.hypot(sa.x - sa.target.x, sa.y - sa.target.y) < 6 && Math.hypot(sb.x - sb.target!.x, sb.y - sb.target!.y) < 6) break;
    }
    sa.x = sa.target.x; sa.y = sa.target.y;
    sb.x = sb.target!.x; sb.y = sb.target!.y;
    sa.pose = sb.pose = "crouch";
    // fighters step up in size so the exchange reads
    sa.scale = scaleA * 1.4; sb.scale = scaleB * 1.4;
    sa.heading = 0;
    sb.heading = Math.PI;
    const maxA = energy(parseHex(a.genome)), maxB = energy(parseHex(b.genome));
    this.rings = { a: maxA, b: maxB, maxA, maxB };
    await wait(400);

    const homeA = { x: sa.x, y: sa.y }, homeB = { x: sb.x, y: sb.y };
    const reachA = 40 * sa.scale, reachB = 40 * sb.scale;
    const slow = this.reduced ? 0.4 : 1;
    for (let i = 0; i < res.rounds.length; i++) {
      const rd = res.rounds[i];
      const last = i === res.rounds.length - 1 || (i >= 2 && (rd.winner === 1 ? res.rounds.slice(0, i + 1).filter((r) => r.winner === 1).length : res.rounds.slice(0, i + 1).filter((r) => r.winner === 2).length) >= 3);
      onRound(i, res);
      this.floats.push({ x: ring.x, y: ring.y - ring.r * 0.95, text: `Round ${i + 1}`, color: "rgba(244,242,238,0.8)", t: 1.3, size: 16 });
      this.floats.push({ x: homeA.x, y: homeA.y - 96, text: String(rd.bidA), color: rd.winner === 1 ? "#ff9f2e" : "rgba(244,242,238,0.55)", t: 1.4, size: 20 });
      this.floats.push({ x: homeB.x, y: homeB.y - 96, text: String(rd.bidB), color: rd.winner === 2 ? "#ff9f2e" : "rgba(244,242,238,0.55)", t: 1.4, size: 20 });
      // wind up: both rear back and lift their front legs
      this.move(sa, homeA.x - 22, homeA.y, 260 * slow);
      this.move(sb, homeB.x + 22, homeB.y, 260 * slow);
      this.raise(sa, 0.6, 260 * slow); this.raise(sb, 0.6, 260 * slow);
      await wait(300 * slow);
      // charge into each other; harder bids hit harder
      const power = Math.min(1.6, 0.45 + (rd.bidA + rd.bidB) / 60);
      this.move(sa, ring.x - reachA, ring.y, 170 * slow, easeIn);
      this.move(sb, ring.x + reachB, ring.y, 170 * slow, easeIn);
      this.raise(sa, 1, 170 * slow); this.raise(sb, 1, 170 * slow);
      await wait(175 * slow);
      this.burst(ring.x, ring.y - 6, Math.round(14 + power * 18), power);
      sa.hurt = sb.hurt = 0.5;
      // a quick exchange of stabs at close range
      const jabs = 2 + (rd.bidA + rd.bidB > 40 ? 1 : 0);
      for (let j = 0; j < jabs; j++) {
        const who = j % 2 === 0 ? sa : sb, other = who === sa ? sb : sa;
        who.lunge = 16; this.raise(who, 1, 60);
        await wait(110 * slow);
        other.hurt = Math.max(other.hurt, 0.55);
        this.burst(ring.x + (who === sa ? 8 : -8), ring.y - 4, 8, power * 0.6);
        await wait(90 * slow);
      }
      // the higher bid shoves through, the loser is thrown back
      const winSp = rd.winner === 1 ? sa : rd.winner === 2 ? sb : null;
      const loseSp = rd.winner === 1 ? sb : rd.winner === 2 ? sa : null;
      if (winSp && loseSp) {
        const dir = loseSp === sa ? -1 : 1;
        const home = loseSp === sa ? homeA : homeB;
        winSp.lunge = 26;
        this.move(winSp, ring.x + dir * 10, ring.y, 160 * slow);
        this.burst(ring.x + dir * 30, ring.y - 8, Math.round(22 + power * 22), power * 1.25);
        loseSp.hurt = 1;
        this.raise(loseSp, 0, 120);
        this.move(loseSp, home.x + dir * (last ? 70 : 34), home.y + (last ? 10 : 0), (last ? 520 : 380) * slow, easeOutBack);
        this.floats.push({ x: home.x, y: home.y - 40, text: rd.byLegs ? "tie, more legs wins" : "hit", color: rd.byLegs ? "#f4f2ee" : "#ff6b6b", t: 0.9, size: 14 });
      } else {
        this.burst(ring.x, ring.y, 20, power);
        this.move(sa, homeA.x - 20, homeA.y, 320 * slow, easeOutBack);
        this.move(sb, homeB.x + 20, homeB.y, 320 * slow, easeOutBack);
      }
      this.rings = { a: rd.energyA, b: rd.energyB, maxA, maxB };
      await wait((last ? 650 : 480) * slow);
      if (last) break;
      // reset to the marks
      this.raise(sa, 0.15, 300); this.raise(sb, 0.15, 300);
      this.move(sa, homeA.x, homeA.y, 420 * slow);
      this.move(sb, homeB.x, homeB.y, 420 * slow);
      await wait(520 * slow);
    }
    this.raise(sa, 0, 300); this.raise(sb, 0, 300);
    onRound(res.rounds.length, res);
    const winner = res.winner === 1 ? sa : res.winner === 2 ? sb : null;
    const loser = res.winner === 1 ? sb : res.winner === 2 ? sa : null;
    if (loser) { loser.pose = "flip"; loser.poseT = 1.6; }
    if (winner) { winner.pose = "dance"; winner.poseT = 1.6; }
    await wait(1700);
    this.rings = null;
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
    const dt = Math.min(0.05, (t - this.last) / 1000);
    this.last = t;
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.w, this.h);
    for (const w of this.tweens) {
      w.t = Math.min(w.d, w.t + dt);
      const k = w.ease(w.t / w.d);
      if (w.key === "strike") w.sp.strike = w.x0 + (w.x1 - w.x0) * k;
      else { w.sp.x = w.x0 + (w.x1 - w.x0) * k; w.sp.y = w.y0 + (w.y1 - w.y0) * k; }
    }
    this.tweens = this.tweens.filter((w) => w.t < w.d);
    ctx.save();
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
    if (this.rings && this.fighting) this.drawRings();
    this.drawSparks(dt);
    ctx.restore();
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

  private drawRings() {
    const ctx = this.ctx, r = this.rings!, { a, b } = this.fighting!;
    for (const [sp, val, max] of [[a, r.a, r.maxA], [b, r.b, r.maxB]] as const) {
      const w = 74, x = sp.x - w / 2, y = sp.y - 58 * sp.scale;
      const k = Math.max(0, val) / max;
      ctx.save();
      ctx.fillStyle = "rgba(244,242,238,0.12)";
      roundRect(ctx, x, y, w, 6, 3); ctx.fill();
      ctx.fillStyle = `hsl(${sp.hue}, ${coreSat(sp.hue)}%, 60%)`;
      ctx.shadowColor = ctx.fillStyle as string; ctx.shadowBlur = 10;
      if (k > 0) { roundRect(ctx, x, y, Math.max(6, w * k), 6, 3); ctx.fill(); }
      ctx.shadowBlur = 0;
      ctx.font = '500 11px "Geist Mono", monospace'; ctx.textAlign = "center"; ctx.fillStyle = "rgba(244,242,238,0.7)";
      ctx.fillText(`${Math.max(0, val)} energy`, sp.x, y + 20);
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
