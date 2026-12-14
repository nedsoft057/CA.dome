// A gnome, drawn as the CA.dome machine: a rendered body sprite with legs that
// actually walk (foot planting + 2-bone IK). The genome decides everything you
// see: how many of the 8 sockets carry a leg, body size, gait, and the colour
// of the core glowing inside the glass.
import { Genome, legs as legCount, SIZE, AGGRO, CHAOS, temper } from "./genes";

type V = { x: number; y: number };

interface Leg {
  side: 1 | -1;
  socket: V; // in body space, x forward
  angle: number;
  reach: number;
  foot: V;
  from: V;
  to: V;
  t: number;
  group: number;
}

// ---------------------------------------------------------------- sprite

const SPRITE_W = 560, SPRITE_H = 236; // body.png, head pointing +x
const BODY_LEN = 92; // drawn length at scale 1
const K = BODY_LEN / SPRITE_W;
// leg sockets measured on the render, relative to the sprite centre
const SOCKETS_X = [187, 144, 101, 58].map((x) => x * K); // front to back
const SOCKET_Y = 78 * K;

const base = new Image();
base.src = "/img/body.png";
const ready = new Promise<void>((r) => (base.onload = () => r()));
const tinted = new Map<number, HTMLCanvasElement>();

/** The body sprite with its core re-lit in this gnome's colour. */
function spriteFor(h: number): HTMLCanvasElement | null {
  if (!base.complete || !base.naturalWidth) return null;
  const key = h;
  let c = tinted.get(key);
  if (c) return c;
  c = document.createElement("canvas");
  c.width = SPRITE_W;
  c.height = SPRITE_H;
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(base, 0, 0, SPRITE_W, SPRITE_H);
  const img = ctx.getImageData(0, 0, SPRITE_W, SPRITE_H);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i] / 255, g = d[i + 1] / 255, b = d[i + 2] / 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, ch = max - min;
    if (ch < 0.12) continue; // graphite and glass stay neutral
    const s = ch / (1 - Math.abs(2 * l - 1) || 1);
    const [nr, ng, nb] = hsl(key, Math.min(1, s * 1.05) * coreSat(key) / 96, l);
    d[i] = nr; d[i + 1] = ng; d[i + 2] = nb;
  }
  ctx.putImageData(img, 0, 0);
  tinted.set(key, c);
  return c;
}

function hsl(h: number, s: number, l: number): [number, number, number] {
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [f(0) * 255, f(8) * 255, f(4) * 255];
}

/**
 * The hue gene picks one of six core tones. A short, warm palette keeps the
 * dome looking like one product line instead of a bag of sweets.
 */
const CORES = [34, 22, 12, 44, 200, 0]; // amber, ember, red ember, gold, ice, white
export function coreHue(g: Genome) { return CORES[Math.min(5, Math.floor((g[0] / 256) * 6))]; }
const coreSat = (h: number) => (h === 0 ? 0 : h === 200 ? 60 : 96);
export const coreColor = (g: Genome, a = 1) => { const h = coreHue(g); return `hsla(${h}, ${coreSat(h)}%, ${h === 0 ? 92 : 60}%, ${a})`; };

// ---------------------------------------------------------------- spider

export class Spider {
  id: number;
  genome: Genome;
  x: number;
  y: number;
  heading: number;
  speed = 0;
  scale: number;
  legs: Leg[] = [];
  wanderPhase: number;
  target: V | null = null;
  pose: "walk" | "crouch" | "flip" | "dance" = "walk";
  poseT = 0;
  lunge = 0;
  /** 0..1, front legs raised and stabbing forward */
  strike = 0;
  /** 0..1, white-hot flash when hit */
  hurt = 0;
  /** height above the floor, for jumps and web swings */
  z = 0;
  /** 0..1 red grit aura */
  aura = 0;
  selected = false;
  alpha = 1;
  glow = 1;
  baseSpeed: number;
  jitter: number;
  hue: number;

  constructor(id: number, genome: Genome, x: number, y: number, scale = 1) {
    this.id = id;
    this.genome = genome;
    this.x = x;
    this.y = y;
    this.heading = Math.random() * Math.PI * 2;
    this.wanderPhase = Math.random() * 1000;
    this.scale = scale * (0.86 + (genome[SIZE] / 255) * 0.34);
    this.hue = coreHue(genome);
    const t = temper(genome);
    this.baseSpeed = (t === "Brawler" ? 52 : t === "Turtle" ? 24 : t === "Wildcard" ? 44 : 34) * (0.85 + (genome[AGGRO] / 255) * 0.3);
    this.jitter = 0.4 + (genome[CHAOS] / 255) * 1.6;
    this.buildLegs();
  }

  buildLegs() {
    this.legs = [];
    const n = legCount(this.genome);
    const left = Math.ceil(n / 2), right = n - left;
    // which sockets carry a leg, front (0) to back (3)
    const pick = (count: number) => (count >= 4 ? [0, 1, 2, 3] : count === 3 ? [0, 1, 3] : count === 2 ? [0, 3] : [1]);
    for (const [side, count] of [[-1, left], [1, right]] as const) {
      pick(count).forEach((i, k) => {
        const leg: Leg = {
          side,
          socket: { x: SOCKETS_X[i], y: side * SOCKET_Y },
          angle: side * (0.5 + i * 0.66),
          reach: 52 + (i === 0 || i === 3 ? 6 : 0),
          foot: { x: 0, y: 0 }, from: { x: 0, y: 0 }, to: { x: 0, y: 0 }, t: 1,
          group: (k + (side > 0 ? 1 : 0)) % 2,
        };
        leg.foot = this.restFoot(leg);
        this.legs.push(leg);
      });
    }
  }

  private toWorld(p: V): V {
    const c = Math.cos(this.heading), s = Math.sin(this.heading), k = this.scale;
    return { x: this.x + (p.x * c - p.y * s) * k, y: this.y + (p.x * s + p.y * c) * k };
  }

  private restFoot(leg: Leg, lead = 0): V {
    const sock = this.toWorld(leg.socket);
    const a = this.heading + leg.angle, r = leg.reach * this.scale;
    return {
      x: sock.x + Math.cos(a) * r + Math.cos(this.heading) * lead,
      y: sock.y + Math.sin(a) * r + Math.sin(this.heading) * lead,
    };
  }

  update(dt: number, time: number) {
    if (this.pose === "walk") {
      let desired = this.heading, want = this.baseSpeed;
      if (this.target) {
        const dx = this.target.x - this.x, dy = this.target.y - this.y, d = Math.hypot(dx, dy);
        desired = Math.atan2(dy, dx);
        want = d < 4 ? 0 : Math.min(this.baseSpeed * 1.8, d * 1.8);
      } else {
        const n = Math.sin(time * 0.0007 * this.jitter + this.wanderPhase) + Math.sin(time * 0.0013 + this.wanderPhase * 2.1) * 0.6;
        desired = this.heading + n * 0.9 * dt;
        if (Math.sin(time * 0.0004 + this.wanderPhase) > 0.8) want = 0;
      }
      let da = desired - this.heading;
      while (da > Math.PI) da -= Math.PI * 2;
      while (da < -Math.PI) da += Math.PI * 2;
      this.heading += Math.max(-3 * dt, Math.min(3 * dt, da));
      this.speed += (want - this.speed) * Math.min(1, dt * 4);
      this.x += Math.cos(this.heading) * this.speed * dt;
      this.y += Math.sin(this.heading) * this.speed * dt;
    } else {
      this.speed *= 0.9;
    }
    if (this.poseT > 0) this.poseT = Math.max(0, this.poseT - dt);
    this.lunge *= Math.pow(0.02, dt);
    this.hurt *= Math.pow(0.004, dt);
    this.aura *= Math.pow(0.25, dt);
    this.glow = 0.82 + Math.sin(time * 0.003 + this.wanderPhase) * 0.18;
    this.stepLegs(dt);
  }

  private stepLegs(dt: number) {
    const stepTime = 0.15, threshold = 16 * this.scale;
    const moving = this.legs.filter((l) => l.t < 1);
    const busy = moving.length ? moving[0].group : -1;
    for (const leg of this.legs) {
      if (leg.t < 1) {
        leg.t = Math.min(1, leg.t + dt / stepTime);
        const e = leg.t < 0.5 ? 2 * leg.t * leg.t : 1 - Math.pow(-2 * leg.t + 2, 2) / 2;
        leg.foot = { x: leg.from.x + (leg.to.x - leg.from.x) * e, y: leg.from.y + (leg.to.y - leg.from.y) * e };
        continue;
      }
      const rest = this.restFoot(leg);
      const d = Math.hypot(rest.x - leg.foot.x, rest.y - leg.foot.y);
      const far = d > leg.reach * this.scale * 1.2;
      if (far || this.pose !== "walk") {
        const f = far ? 1 : Math.min(1, dt * 6);
        leg.foot.x += (rest.x - leg.foot.x) * f;
        leg.foot.y += (rest.y - leg.foot.y) * f;
        continue;
      }
      if (d > threshold && (busy === -1 || busy === leg.group)) {
        leg.from = { ...leg.foot };
        leg.to = this.restFoot(leg, this.speed * 0.12 + 3);
        leg.t = 0;
      }
    }
  }

  draw(ctx: CanvasRenderingContext2D) {
    const k = this.scale;
    const ox = Math.cos(this.heading) * this.lunge, oy = Math.sin(this.heading) * this.lunge;
    ctx.save();
    ctx.globalAlpha = this.alpha;
    ctx.translate(ox, oy);

    // glow pooled on the floor under the core
    const core = this.toWorld({ x: -18, y: 0 });
    const pool = ctx.createRadialGradient(core.x, core.y, 0, core.x, core.y, 70 * k);
    pool.addColorStop(0, `hsla(${this.hue}, ${coreSat(this.hue)}%, 58%, ${0.2 * this.glow})`);
    pool.addColorStop(1, `hsla(${this.hue}, ${coreSat(this.hue)}%, 58%, 0)`);
    ctx.fillStyle = pool;
    ctx.fillRect(core.x - 70 * k, core.y - 70 * k, 140 * k, 140 * k);

    // contact shadow
    const zs = 1 / (1 + this.z / 90);
    ctx.fillStyle = `rgba(0,0,0,${0.55 * zs})`;
    ctx.beginPath();
    ctx.ellipse(this.x + 3, this.y + 6, 44 * k * zs, 22 * k * zs, this.heading, 0, Math.PI * 2);
    ctx.fill();
    if (this.z > 0.5) {
      // airborne: lift and grow a little, as if closer to the eye
      const g = 1 + this.z / 320;
      ctx.translate(this.x, this.y - this.z);
      ctx.scale(g, g);
      ctx.translate(-this.x, -this.y);
    }
    if (this.aura > 0.02) {
      const ag = ctx.createRadialGradient(this.x, this.y, 10 * k, this.x, this.y, 80 * k);
      ag.addColorStop(0, `rgba(255,70,50,${0.45 * this.aura})`);
      ag.addColorStop(1, "rgba(255,70,50,0)");
      ctx.fillStyle = ag;
      ctx.beginPath(); ctx.arc(this.x, this.y, 80 * k, 0, Math.PI * 2); ctx.fill();
    }

    const flip = this.pose === "flip" ? Math.min(1, this.poseT * 2) : Math.min(0.55, this.z / 60);
    for (const leg of this.legs) this.drawLeg(ctx, leg, flip);

    // body sprite
    const spr = spriteFor(this.hue);
    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.rotate(this.heading);
    const w = BODY_LEN * k, h = (BODY_LEN * SPRITE_H / SPRITE_W) * k;
    if (spr) ctx.drawImage(spr, -w / 2, -h / 2, w, h);
    if (spr && this.hurt > 0.02) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = Math.min(1, this.hurt) * 0.85;
      ctx.drawImage(spr, -w / 2, -h / 2, w, h);
      ctx.restore();
    }
    // the core breathes
    ctx.globalCompositeOperation = "lighter";
    const cg = ctx.createRadialGradient(-w * 0.2, 0, 0, -w * 0.2, 0, h * 0.42);
    cg.addColorStop(0, `hsla(${this.hue}, ${coreSat(this.hue)}%, 64%, ${0.35 * this.glow})`);
    cg.addColorStop(1, `hsla(${this.hue}, ${coreSat(this.hue)}%, 64%, 0)`);
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.arc(-w * 0.2, 0, h * 0.42, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    if (this.selected) {
      ctx.strokeStyle = `hsla(${this.hue}, ${coreSat(this.hue)}%, 66%, 0.85)`;
      ctx.lineWidth = 1.2;
      const r = 66 * k, t = performance.now() * 0.0006;
      for (let i = 0; i < 4; i++) {
        ctx.beginPath();
        ctx.arc(this.x, this.y, r, t + (i * Math.PI) / 2, t + (i * Math.PI) / 2 + 0.9);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  private drawLeg(ctx: CanvasRenderingContext2D, leg: Leg, flip: number) {
    const k = this.scale;
    const hip = this.toWorld(leg.socket);
    let foot = leg.foot;
    let lift = leg.t < 1 ? Math.sin(leg.t * Math.PI) * 6 * k : 0;
    if (this.strike > 0.01 && (leg.socket.x === SOCKETS_X[0] || leg.socket.x === SOCKETS_X[1])) {
      const front = leg.socket.x === SOCKETS_X[0];
      const aim = this.toWorld({ x: leg.socket.x + (front ? 70 : 34), y: leg.side * (front ? 16 : 40) });
      const s = this.strike * (front ? 1 : 0.55);
      foot = { x: foot.x + (aim.x - foot.x) * s, y: foot.y + (aim.y - foot.y) * s };
      lift += this.strike * (front ? 14 : 6) * k;
    }
    if (flip > 0) foot = { x: hip.x + (foot.x - hip.x) * (1 - flip * 0.6), y: hip.y + (foot.y - hip.y) * (1 - flip * 0.6) };
    const knee = ik(hip, foot, 30 * k, 36 * k, leg.side, lift);
    const tip = { x: foot.x, y: foot.y - lift * 0.3 };
    segment(ctx, hip, knee, 4.6 * k, 3.4 * k);
    segment(ctx, knee, tip, 3.2 * k, 1.2 * k);
    joint(ctx, knee, 3.3 * k);
    joint(ctx, hip, 3.6 * k);
  }

  hit(px: number, py: number) {
    return Math.hypot(px - this.x, py - this.y) < 48 * this.scale;
  }
}

/** A machined leg segment: tapered, lit along one edge like brushed titanium. */
function segment(ctx: CanvasRenderingContext2D, a: V, b: V, w0: number, w1: number) {
  const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len, ny = dx / len;
  const g = ctx.createLinearGradient(a.x + nx * w0, a.y + ny * w0, a.x - nx * w0, a.y - ny * w0);
  g.addColorStop(0, "#9aa0a8");
  g.addColorStop(0.35, "#4a4f57");
  g.addColorStop(1, "#15171b");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(a.x + (nx * w0) / 2, a.y + (ny * w0) / 2);
  ctx.lineTo(b.x + (nx * w1) / 2, b.y + (ny * w1) / 2);
  ctx.lineTo(b.x - (nx * w1) / 2, b.y - (ny * w1) / 2);
  ctx.lineTo(a.x - (nx * w0) / 2, a.y - (ny * w0) / 2);
  ctx.closePath();
  ctx.fill();
}

function joint(ctx: CanvasRenderingContext2D, p: V, r: number) {
  const g = ctx.createRadialGradient(p.x - r * 0.4, p.y - r * 0.4, r * 0.1, p.x, p.y, r);
  g.addColorStop(0, "#c9ced6");
  g.addColorStop(0.5, "#5a5f68");
  g.addColorStop(1, "#16181c");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
  ctx.fill();
}

function ik(hip: V, foot: V, a: number, b: number, side: number, lift: number): V {
  const dx = foot.x - hip.x, dy = foot.y - hip.y;
  const d = Math.min(Math.hypot(dx, dy), a + b - 0.01);
  const cosA = (a * a + d * d - b * b) / (2 * a * d || 1);
  const ang = Math.acos(Math.max(-1, Math.min(1, cosA)));
  const k = Math.atan2(dy, dx) - side * ang;
  return { x: hip.x + Math.cos(k) * a, y: hip.y + Math.sin(k) * a - lift };
}

/** Still portrait of a genome for lists and panels. */
export async function portrait(canvas: HTMLCanvasElement, g: Genome) {
  await ready;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = canvas.clientWidth || 64, h = canvas.clientHeight || 64;
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  const ctx = canvas.getContext("2d")!;
  ctx.scale(dpr, dpr);
  const sp = new Spider(0, g, w / 2, h / 2 + 2, (w / 64) * 0.4);
  sp.heading = -Math.PI / 2;
  sp.buildLegs();
  sp.pose = "crouch";
  for (let i = 0; i < 30; i++) sp.update(0.05, 0);
  sp.draw(ctx);
}

export const spritesReady = ready;
export { coreSat };
