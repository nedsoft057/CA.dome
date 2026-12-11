// The dome: a glass terrarium where every hatched gnome walks as a spider.
// It also replays fights round by round and hatches eggs.
import { Spider } from "./spider";
import { parseHex, clash as replay, energy, type Result } from "./genes";
import type { GnomeView } from "./chain";

interface Egg { id: number; x: number; y: number; hue: number; wobble: number }
interface Float { x: number; y: number; text: string; color: string; t: number }

export class Dome {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  w = 0;
  h = 0;
  spiders = new Map<number, Spider>();
  eggs = new Map<number, Egg>();
  floats: Float[] = [];
  selected = -1;
  onSelect: (id: number) => void = () => {};
  private fighting: { a: Spider; b: Spider } | null = null;
  private rings: { a: number; b: number; maxA: number; maxB: number } | null = null;
  private last = performance.now();
  private reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d")!;
    this.resize();
    new ResizeObserver(() => this.resize()).observe(canvas);
    canvas.addEventListener("click", (e) => {
      const r = canvas.getBoundingClientRect();
      const x = e.clientX - r.left, y = e.clientY - r.top;
      for (const sp of this.spiders.values()) {
        if (sp.hit(x, y)) return this.select(sp.id, true);
      }
      this.select(-1, true);
    });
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

  /** Floor of the dome: an ellipse the spiders stay inside. */
  private floor() {
    return { cx: this.w / 2, cy: this.h * 0.54, rx: this.w * 0.44, ry: this.h * 0.4 };
  }

  private randomSpot() {
    const f = this.floor();
    const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * 0.8;
    return { x: f.cx + Math.cos(a) * f.rx * r, y: f.cy + Math.sin(a) * f.ry * r };
  }

  sync(gnomes: GnomeView[]) {
    const scale = this.w < 600 ? 0.56 : 0.92;
    const seen = new Set<number>();
    for (const g of gnomes) {
      seen.add(g.id);
      if (g.alive) {
        if (this.eggs.has(g.id)) {
          const egg = this.eggs.get(g.id)!;
          this.eggs.delete(g.id);
          this.spawn(g, egg.x, egg.y, scale, true);
        } else if (!this.spiders.has(g.id)) {
          const p = this.randomSpot();
          this.spawn(g, p.x, p.y, scale, false);
        }
      } else if (!this.eggs.has(g.id)) {
        const f = this.floor();
        const n = this.eggs.size;
        this.eggs.set(g.id, { id: g.id, x: f.cx - f.rx * 0.62 + n * 26, y: f.cy + f.ry * 0.58, hue: g.hue, wobble: Math.random() * 10 });
      }
    }
    for (const id of [...this.spiders.keys()]) if (!seen.has(id)) this.spiders.delete(id);
  }

  private spawn(g: GnomeView, x: number, y: number, scale: number, hatched: boolean) {
    const sp = new Spider(g.id, parseHex(g.genome), x, y, scale);
    if (hatched) {
      sp.alpha = 0;
      this.floats.push({ x, y: y - 56, text: `${g.name} hatched`, color: "#4f5be8", t: 2.4 });
    }
    this.spiders.set(g.id, sp);
  }

  select(id: number, fromClick = false) {
    this.selected = id;
    for (const sp of this.spiders.values()) sp.selected = sp.id === id;
    if (fromClick) this.onSelect(id);
  }

  /** Walks a pair of gnomes into the middle and replays their fight round by round. */
  async playFight(a: GnomeView, b: GnomeView, seed: string, onRound: (i: number, res: Result) => void): Promise<Result> {
    const res = replay(parseHex(a.genome), parseHex(b.genome), seed);
    const sa = this.spiders.get(a.id), sb = this.spiders.get(b.id);
    if (!sa || !sb || this.fighting) return res;
    this.fighting = { a: sa, b: sb };
    const f = this.floor();
    const gap = Math.min(110, this.w * 0.12);
    sa.target = { x: f.cx - gap, y: f.cy };
    sb.target = { x: f.cx + gap, y: f.cy };
    for (const sp of this.spiders.values()) if (sp !== sa && sp !== sb) sp.alpha = 0.28;
    await wait(this.reduced ? 200 : 1700);
    sa.pose = sb.pose = "crouch";
    sa.heading = 0;
    sb.heading = Math.PI;
    const maxA = energy(parseHex(a.genome)), maxB = energy(parseHex(b.genome));
    this.rings = { a: maxA, b: maxB, maxA, maxB };
    await wait(400);

    for (let i = 0; i < res.rounds.length; i++) {
      const rd = res.rounds[i];
      onRound(i, res);
      sa.lunge = 6 + rd.bidA * 0.9;
      sb.lunge = 6 + rd.bidB * 0.9;
      this.floats.push({ x: sa.x, y: sa.y - 46, text: String(rd.bidA), color: rd.winner === 1 ? "#1f9d74" : "#626b8c", t: 1.2 });
      this.floats.push({ x: sb.x, y: sb.y - 46, text: String(rd.bidB), color: rd.winner === 2 ? "#1f9d74" : "#626b8c", t: 1.2 });
      await wait(this.reduced ? 300 : 650);
      const loser = rd.winner === 1 ? sb : rd.winner === 2 ? sa : null;
      if (loser) {
        loser.x += (loser === sa ? -1 : 1) * 10;
        if (rd.byLegs) this.floats.push({ x: (sa.x + sb.x) / 2, y: sa.y + 44, text: "tie, more legs wins", color: "#4f5be8", t: 1.4 });
      }
      this.rings = { a: rd.energyA, b: rd.energyB, maxA, maxB };
      await wait(this.reduced ? 300 : 800);
    }
    onRound(res.rounds.length, res);
    const winner = res.winner === 1 ? sa : res.winner === 2 ? sb : null;
    const loser = res.winner === 1 ? sb : res.winner === 2 ? sa : null;
    if (loser) { loser.pose = "flip"; loser.poseT = 1.6; }
    if (winner) { winner.pose = "dance"; winner.poseT = 1.6; }
    await wait(1700);
    this.rings = null;
    for (const sp of this.spiders.values()) { sp.alpha = 1; sp.pose = "walk"; sp.target = null; }
    this.fighting = null;
    return res;
  }

  /** Two parents meet, and an egg appears between them. */
  async courtship(a: number, b: number) {
    const sa = this.spiders.get(a), sb = this.spiders.get(b);
    if (!sa || !sb) return;
    const f = this.floor();
    sa.target = { x: f.cx - 40, y: f.cy - 10 };
    sb.target = { x: f.cx + 40, y: f.cy - 10 };
    await wait(this.reduced ? 200 : 1600);
    sa.target = sb.target = null;
  }

  private frame(t: number) {
    const dt = Math.min(0.05, (t - this.last) / 1000);
    this.last = t;
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.w, this.h);
    this.drawFloor();

    const f = this.floor();
    const list = [...this.spiders.values()];
    for (const sp of list) {
      if (sp.alpha < 1 && !this.fighting) sp.alpha = Math.min(1, sp.alpha + dt * 1.5);
      if (!sp.target) {
        // stay on the floor: steer back toward the middle near the rim
        const nx = (sp.x - f.cx) / f.rx, ny = (sp.y - f.cy) / f.ry;
        const d = nx * nx + ny * ny;
        if (d > 0.72) {
          const back = Math.atan2(f.cy - sp.y, f.cx - sp.x);
          let da = back - sp.heading;
          while (da > Math.PI) da -= Math.PI * 2;
          while (da < -Math.PI) da += Math.PI * 2;
          sp.heading += da * Math.min(1, dt * (d > 0.95 ? 6 : 2));
        }
        // keep a little distance from each other
        for (const o of list) {
          if (o === sp) continue;
          const dx = sp.x - o.x, dy = sp.y - o.y, dd = Math.hypot(dx, dy);
          const room = 78 * sp.scale;
          if (dd < room && dd > 0) { sp.x += (dx / dd) * (room - dd) * dt * 2; sp.y += (dy / dd) * (room - dd) * dt * 2; }
        }
      }
      if (sp.pose === "dance" && sp.poseT > 0) sp.heading += dt * 9;
      sp.update(this.reduced ? dt * 0.4 : dt, t);
    }
    for (const egg of this.eggs.values()) this.drawEgg(egg, t);
    list.sort((p, q) => p.y - q.y).forEach((sp) => sp.draw(ctx));
    if (this.rings && this.fighting) this.drawRings();
    this.drawFloats(dt);
    requestAnimationFrame((tt) => this.frame(tt));
  }

  private drawFloor() {
    const ctx = this.ctx, f = this.floor();
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(f.cx, f.cy, f.rx, f.ry, 0, 0, Math.PI * 2);
    const g = ctx.createRadialGradient(f.cx, f.cy - f.ry * 0.3, 10, f.cx, f.cy, f.rx);
    g.addColorStop(0, "rgba(255,255,255,0.95)");
    g.addColorStop(1, "rgba(214,222,245,0.55)");
    ctx.fillStyle = g;
    ctx.fill();
    ctx.clip();
    // a fine 4px-feel dot grid, spaced for legibility
    ctx.fillStyle = "rgba(79, 91, 232, 0.12)";
    for (let x = f.cx - f.rx; x < f.cx + f.rx; x += 16) {
      for (let y = f.cy - f.ry; y < f.cy + f.ry; y += 16) ctx.fillRect(x, y, 1.4, 1.4);
    }
    ctx.restore();
    ctx.strokeStyle = "rgba(255,255,255,0.95)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(f.cx, f.cy, f.rx, f.ry, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = "rgba(79, 91, 232, 0.16)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(f.cx, f.cy, f.rx + 6, f.ry + 6, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  private drawEgg(e: Egg, t: number) {
    const ctx = this.ctx;
    const wob = Math.sin(t * 0.006 + e.wobble) * 0.12;
    ctx.save();
    ctx.translate(e.x, e.y);
    ctx.rotate(wob);
    ctx.fillStyle = "rgba(40,52,110,0.1)";
    ctx.beginPath(); ctx.ellipse(3, 12, 11, 5, 0, 0, Math.PI * 2); ctx.fill();
    const g = ctx.createRadialGradient(-4, -6, 1, 0, 0, 16);
    g.addColorStop(0, "#fff");
    g.addColorStop(1, `hsl(${e.hue} 60% 80%)`);
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.ellipse(0, 0, 10, 13, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  private drawRings() {
    const ctx = this.ctx, r = this.rings!, { a, b } = this.fighting!;
    for (const [sp, val, max] of [[a, r.a, r.maxA], [b, r.b, r.maxB]] as const) {
      ctx.save();
      ctx.lineWidth = 4;
      ctx.lineCap = "round";
      ctx.strokeStyle = "rgba(214,222,245,0.9)";
      ctx.beginPath(); ctx.arc(sp.x, sp.y, 50 * sp.scale, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = "#4f5be8";
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, 50 * sp.scale, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * Math.max(0, val)) / max);
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawFloats(dt: number) {
    const ctx = this.ctx;
    this.floats = this.floats.filter((fl) => (fl.t -= dt) > 0);
    for (const fl of this.floats) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, fl.t * 2);
      ctx.font = "700 15px Manrope, sans-serif";
      ctx.textAlign = "center";
      ctx.fillStyle = fl.color;
      ctx.fillText(fl.text, fl.x, fl.y - (1.4 - fl.t) * 14);
      ctx.restore();
    }
  }
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
