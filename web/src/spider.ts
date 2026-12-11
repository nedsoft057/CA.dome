// A procedural spider whose body is read straight from its genome:
// leg count from LEGS, shell colour from HUE, body size from SIZE,
// and gait from its temper. Legs walk with real foot planting and 2-bone IK.
import { Genome, legs as legCount, hue as hueOf, SIZE, AGGRO, CHAOS, temper } from "./genes";

type V = { x: number; y: number };

interface Leg {
  side: 1 | -1;
  angle: number; // rest angle relative to heading
  reach: number;
  foot: V;
  from: V;
  to: V;
  t: number; // step progress 0..1, 1 = planted
  group: number;
}

export interface SpiderStyle {
  shell: string;
  shellDark: string;
  shine: string;
  leg: string;
}

export function styleFor(g: Genome): SpiderStyle {
  const h = hueOf(g);
  return {
    shell: `hsl(${h} 70% 74%)`,
    shellDark: `hsl(${h} 45% 52%)`,
    shine: `hsl(${h} 90% 92%)`,
    leg: "#27304f",
  };
}

export class Spider {
  id: number;
  genome: Genome;
  x: number;
  y: number;
  heading: number;
  speed = 0;
  scale: number;
  style: SpiderStyle;
  legs: Leg[] = [];
  wanderPhase: number;
  // set by the dome
  target: V | null = null;
  pose: "walk" | "crouch" | "flip" | "dance" = "walk";
  poseT = 0;
  lunge = 0;
  selected = false;
  alpha = 1;
  baseSpeed: number;
  jitter: number;

  constructor(id: number, genome: Genome, x: number, y: number, scale = 1) {
    this.id = id;
    this.genome = genome;
    this.x = x;
    this.y = y;
    this.heading = Math.random() * Math.PI * 2;
    this.wanderPhase = Math.random() * 1000;
    this.scale = scale * (0.82 + (genome[SIZE] / 255) * 0.5);
    this.style = styleFor(genome);
    const t = temper(genome);
    this.baseSpeed = (t === "Brawler" ? 46 : t === "Turtle" ? 22 : t === "Wildcard" ? 40 : 32) * (0.85 + (genome[AGGRO] / 255) * 0.3);
    this.jitter = 0.4 + (genome[CHAOS] / 255) * 1.6;
    this.buildLegs();
  }

  private buildLegs() {
    const n = legCount(this.genome);
    const left = Math.ceil(n / 2);
    const right = n - left;
    const make = (count: number, side: 1 | -1) => {
      for (let i = 0; i < count; i++) {
        const f = count === 1 ? 0.5 : i / (count - 1);
        const angle = side * (0.45 + f * 2.25); // front to back
        const reach = 40 + Math.sin(f * Math.PI) * 12;
        const leg: Leg = { side, angle, reach, foot: { x: 0, y: 0 }, from: { x: 0, y: 0 }, to: { x: 0, y: 0 }, t: 1, group: (i + (side > 0 ? 0 : 1)) % 2 };
        leg.foot = this.restFoot(leg);
        this.legs.push(leg);
      }
    };
    make(left, -1);
    make(right, 1);
  }

  private restFoot(leg: Leg, lead = 0): V {
    const a = this.heading + leg.angle;
    const r = leg.reach * this.scale;
    const hx = this.x + Math.cos(this.heading) * 6 * this.scale;
    const hy = this.y + Math.sin(this.heading) * 6 * this.scale;
    return {
      x: hx + Math.cos(a) * r + Math.cos(this.heading) * lead,
      y: hy + Math.sin(a) * r + Math.sin(this.heading) * lead,
    };
  }

  /** Move the body toward its target or wander, then let the legs catch up. */
  update(dt: number, time: number) {
    if (this.pose === "walk") {
      let desired = this.heading;
      let want = this.baseSpeed;
      if (this.target) {
        const dx = this.target.x - this.x, dy = this.target.y - this.y;
        const d = Math.hypot(dx, dy);
        desired = Math.atan2(dy, dx);
        want = d < 4 ? 0 : Math.min(this.baseSpeed * 1.6, d * 1.8);
      } else {
        const n = Math.sin(time * 0.0007 * this.jitter + this.wanderPhase) + Math.sin(time * 0.0013 + this.wanderPhase * 2.1) * 0.6;
        desired = this.heading + n * 0.9 * dt;
        // pause now and then, like a real spider
        if (Math.sin(time * 0.0004 + this.wanderPhase) > 0.82) want = 0;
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
    this.stepLegs(dt);
  }

  private stepLegs(dt: number) {
    const stepTime = 0.16;
    const threshold = 14 * this.scale;
    const moving = this.legs.filter((l) => l.t < 1);
    const busyGroup = moving.length ? moving[0].group : -1;
    for (const leg of this.legs) {
      if (leg.t < 1) {
        leg.t = Math.min(1, leg.t + dt / stepTime);
        const e = leg.t < 0.5 ? 2 * leg.t * leg.t : 1 - Math.pow(-2 * leg.t + 2, 2) / 2;
        leg.foot = { x: leg.from.x + (leg.to.x - leg.from.x) * e, y: leg.from.y + (leg.to.y - leg.from.y) * e };
        continue;
      }
      const rest = this.restFoot(leg);
      const d = Math.hypot(rest.x - leg.foot.x, rest.y - leg.foot.y);
      if (d > leg.reach * this.scale * 1.3) {
        // body outran this foot (fast moves, teleports): plant it again
        leg.foot = this.restFoot(leg, 4);
        continue;
      }
      if (d > threshold && (busyGroup === -1 || busyGroup === leg.group)) {
        leg.from = { ...leg.foot };
        leg.to = this.restFoot(leg, this.speed * 0.12 + 3);
        leg.t = 0;
      }
    }
    if (this.pose !== "walk") {
      // settle feet when not walking
      for (const leg of this.legs) if (leg.t >= 1) {
        const rest = this.restFoot(leg);
        leg.foot.x += (rest.x - leg.foot.x) * Math.min(1, dt * 6);
        leg.foot.y += (rest.y - leg.foot.y) * Math.min(1, dt * 6);
      }
    }
  }

  draw(ctx: CanvasRenderingContext2D) {
    const s = this.scale;
    const lx = Math.cos(this.heading) * this.lunge;
    const ly = Math.sin(this.heading) * this.lunge;
    const bx = this.x + lx, by = this.y + ly;
    ctx.save();
    ctx.globalAlpha = this.alpha;

    // shadow
    ctx.fillStyle = "rgba(40, 52, 110, 0.12)";
    ctx.beginPath();
    ctx.ellipse(bx + 5, by + 9, 24 * s, 16 * s, this.heading, 0, Math.PI * 2);
    ctx.fill();

    const flip = this.pose === "flip" ? Math.min(1, this.poseT * 2) : 0;

    // legs
    ctx.strokeStyle = this.style.leg;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (const leg of this.legs) {
      const hx = bx + Math.cos(this.heading) * 6 * s, hy = by + Math.sin(this.heading) * 6 * s;
      const hipA = this.heading + leg.angle * 0.55;
      const hip = { x: hx + Math.cos(hipA) * 5 * s, y: hy + Math.sin(hipA) * 5 * s };
      let foot = leg.foot;
      if (flip > 0) {
        // legs curl in when knocked over
        foot = { x: hip.x + (foot.x - hip.x) * (1 - flip * 0.6), y: hip.y + (foot.y - hip.y) * (1 - flip * 0.6) };
      }
      const lift = leg.t < 1 ? Math.sin(leg.t * Math.PI) * 5 * s : 0;
      const knee = ik(hip, foot, 27 * s, 31 * s, leg.side, lift);
      // femur thicker than tibia, tapering to a fine tip
      ctx.lineWidth = 2.4 * s;
      ctx.beginPath();
      ctx.moveTo(hip.x, hip.y);
      ctx.lineTo(knee.x, knee.y);
      ctx.stroke();
      ctx.lineWidth = 1.5 * s;
      ctx.beginPath();
      ctx.moveTo(knee.x, knee.y);
      ctx.lineTo(foot.x, foot.y - lift * 0.3);
      ctx.stroke();
      ctx.fillStyle = this.style.leg;
      ctx.beginPath();
      ctx.arc(knee.x, knee.y, 1.9 * s, 0, Math.PI * 2);
      ctx.fill();
    }

    // abdomen
    ctx.translate(bx, by);
    ctx.rotate(this.heading);
    const breathe = 1 + Math.sin(performance.now() * 0.004 + this.wanderPhase) * 0.025;
    const grad = ctx.createRadialGradient(-16 * s, -6 * s, 2 * s, -10 * s, 0, 22 * s);
    grad.addColorStop(0, this.style.shine);
    grad.addColorStop(0.45, this.style.shell);
    grad.addColorStop(1, this.style.shellDark);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(-12 * s, 0, 18 * s * breathe, 14 * s * breathe, 0, 0, Math.PI * 2);
    ctx.fill();
    // markings: a stripe per mind gene above 160
    ctx.strokeStyle = "rgba(255,255,255,0.55)";
    ctx.lineWidth = 1.6 * s;
    let k = 0;
    for (let i = 3; i < 8; i++) if (this.genome[i] > 160) {
      ctx.beginPath();
      ctx.arc(-12 * s, 0, (5 + k * 3.4) * s, -0.9, 0.9);
      ctx.stroke();
      k++;
    }
    // head
    ctx.fillStyle = this.style.leg;
    ctx.beginPath();
    ctx.ellipse(8 * s, 0, 8.5 * s, 7.5 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    // eyes
    ctx.fillStyle = this.style.shine;
    for (const [ex, ey, er] of [[12, -3, 1.9], [12, 3, 1.9], [9.5, -4.8, 1.2], [9.5, 4.8, 1.2]]) {
      ctx.beginPath();
      ctx.arc(ex * s, ey * s, er * s, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    if (this.selected) {
      ctx.save();
      ctx.strokeStyle = "rgba(79, 91, 232, 0.6)";
      ctx.setLineDash([4, 5]);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(bx, by, 44 * s, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  hit(px: number, py: number) {
    return Math.hypot(px - this.x, py - this.y) < 36 * this.scale;
  }
}

/** Two-bone IK: returns the knee for a leg from hip to foot, bending outward. */
function ik(hip: V, foot: V, a: number, b: number, side: number, lift: number): V {
  const dx = foot.x - hip.x, dy = foot.y - hip.y;
  let d = Math.hypot(dx, dy);
  d = Math.min(d, a + b - 0.01);
  const cosA = (a * a + d * d - b * b) / (2 * a * d || 1);
  const ang = Math.acos(Math.max(-1, Math.min(1, cosA)));
  const base = Math.atan2(dy, dx);
  const k = base - side * ang;
  return { x: hip.x + Math.cos(k) * a, y: hip.y + Math.sin(k) * a - lift };
}

/** Draws a still portrait of a genome into a small canvas. */
export function portrait(canvas: HTMLCanvasElement, g: Genome) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = canvas.clientWidth || 64, h = canvas.clientHeight || 64;
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  const ctx = canvas.getContext("2d")!;
  ctx.scale(dpr, dpr);
  const sp = new Spider(0, g, w / 2 + 4, h / 2, (w / 64) * 0.62);
  sp.heading = -Math.PI / 2 - 0.35;
  sp.legs = [];
  (sp as any).buildLegs();
  sp.pose = "crouch";
  for (let i = 0; i < 20; i++) sp.update(0.05, 0);
  sp.draw(ctx);
}
