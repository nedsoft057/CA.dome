import "./style.css";
import { Dome } from "./dome";
import { portrait, Spider } from "./spider";
import { GeneNames, parseHex, type Result } from "./genes";
import { SimArena, SIM_ME } from "./sim";
import { gnomeFiles } from "./template";
import * as chain from "./chain";
import type { ClashView, GnomeView, Stats } from "./chain";

// ------------------------------------------------------------------ state

type Mode = "live" | "sim";
const state = {
  mode: "sim" as Mode,
  gnomes: [] as GnomeView[],
  clashes: [] as ClashView[],
  stats: null as Stats | null,
  me: "",
  picks: [] as number[],
  filter: "all",
  attacker: -1, // set when choosing a rival
  busy: false,
};
let sim: SimArena | null = null;

const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector(sel) as T;
const dome = new Dome($<HTMLCanvasElement>("#dome-canvas"));
dome.onSelect = (id) => showInspector(id);

const byId = (id: number) => state.gnomes[id];
const short = (addr: string) => (addr === SIM_ME ? "you" : `${addr.slice(0, 7)}…${addr.slice(-4)}`);
const gnot = (ugnot: number) => `${(ugnot / 1_000_000).toLocaleString(undefined, { maximumFractionDigits: 2 })} GNOT`;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const mine = (g: GnomeView) => !!state.me && g.owner === state.me;

let toastTimer = 0;
function toast(msg: string, err = false) {
  const t = $("#toast");
  t.textContent = msg;
  t.classList.toggle("err", err);
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => (t.hidden = true), err ? 6000 : 3500);
}

// ------------------------------------------------------------------ data

async function load() {
  if (state.mode === "live") {
    const [gnomes, clashes, stats] = await Promise.all([chain.loadGnomes(), chain.loadClashes(40), chain.loadStats()]);
    state.gnomes = gnomes;
    state.clashes = clashes;
    state.stats = stats;
  } else {
    state.gnomes = sim!.gnomes.map((g) => ({ ...g }));
    state.clashes = [...sim!.clashes].reverse().slice(0, 40);
    state.stats = sim!.stats();
  }
  render();
}

async function boot() {
  if (chain.CONFIG.arena) {
    try {
      state.mode = "live";
      await load();
      ($("#link-arena") as HTMLAnchorElement).href = chain.gnowebLink(chain.CONFIG.arena);
      $("#genes-path").textContent = chain.CONFIG.genes.replace(/^gno\.land\//, "") || "p/genes";
      setInterval(() => !state.busy && load().catch(() => {}), 15_000);
      return;
    } catch (e) {
      console.warn("arena unreachable, using the local dome", e);
    }
  }
  state.mode = "sim";
  sim = new SimArena();
  ($("#link-arena") as HTMLAnchorElement).href = "https://github.com/nedsoft057/Gnodome/tree/main/gno";
  await load();
  // ambient fights so the preview dome is never still
  setInterval(() => {
    if (state.busy || !sim) return;
    const alive = sim.gnomes.filter((g) => g.alive && g.owner !== SIM_ME);
    const a = alive[Math.floor(Math.random() * alive.length)];
    const b = alive[Math.floor(Math.random() * alive.length)];
    if (a && b && a.id !== b.id) {
      sim.height += 3;
      try { sim.clash(a.id, b.id, a.owner); load(); } catch { /* resting */ }
    }
  }, 9000);
}

// ------------------------------------------------------------------ render

function render() {
  const s = state.stats!;
  $("#stat-alive").textContent = String(s.alive);
  $("#stat-gen").textContent = String(s.generations);
  $("#stat-clash").textContent = String(s.clashes);

  const mode = $("#mode");
  mode.className = `mode ${state.mode}`;
  mode.innerHTML = state.mode === "live"
    ? `<i></i>Live on ${esc(chain.CONFIG.chainId)}`
    : `<i></i>Preview: same rules, running in your browser`;

  const c = state.clashes[0];
  const ticker = $("#ticker");
  if (c) {
    const a = byId(c.a), b = byId(c.b);
    const w = c.winner === c.a ? a : c.winner === c.b ? b : null;
    const l = w === a ? b : a;
    ticker.innerHTML = w
      ? `Latest fight: <b>${esc(w.name)}</b> beat ${esc(l.name)}, +${Math.abs(c.deltaA)} rating`
      : `Latest fight: ${esc(a.name)} and ${esc(b.name)} drew`;
  }

  const btn = $<HTMLButtonElement>("#connect");
  btn.textContent = state.me ? short(state.me) : state.mode === "live" ? "Connect Adena" : "Get a gnome";

  dome.sync(state.gnomes);
  renderPool();
  renderTree();
  if (dome.selected >= 0) showInspector(dome.selected);
  if (!$("#breed").hidden) renderBreed();
}

function geneBars(g: GnomeView) {
  const genome = parseHex(g.genome);
  return `<div class="genes">${GeneNames.map((n, i) =>
    `<span>${n}</span><div class="bar${g.mutated[i] ? " mut" : ""}" title="${g.mutated[i] ? "mutated" : ""}"><i style="width:${(genome[i] / 255) * 100}%"></i></div><em>${genome[i]}</em>`,
  ).join("")}</div>`;
}

/** A compact genome barcode: eight bars, body genes then mind genes. */
function dna(g: GnomeView) {
  const genome = parseHex(g.genome);
  return `<div class="dna" style="--h:${g.hue}" aria-label="Genes: ${GeneNames.map((n, i) => `${n} ${genome[i]}`).join(", ")}">${genome
    .map((v, i) => `<i class="${i < 3 ? "body" : ""}${g.mutated[i] ? " mut" : ""}" style="height:${12 + (v / 255) * 88}%" title="${GeneNames[i]} ${v}${g.mutated[i] ? ", mutated" : ""}"></i>`)
    .join("")}</div>`;
}

function renderPool() {
  let list = [...state.gnomes].sort((x, y) => Number(y.alive) - Number(x.alive) || y.rating - x.rating || x.id - y.id);
  if (state.filter === "mine") list = list.filter(mine);
  if (state.filter === "eggs") list = list.filter((g) => !g.alive);
  const grid = $("#pool-grid");
  if (!list.length) {
    grid.innerHTML = `<p class="empty">${state.filter === "mine" ? (state.me ? "You have no gnomes yet. Breed two winners to get one." : "Connect a wallet to see your gnomes.") : "No eggs waiting to hatch."}</p>`;
    return;
  }
  let rank = 0;
  grid.innerHTML = list.map((g) => {
    const picked = state.picks.includes(g.id);
    if (g.alive) rank++;
    let actions = "";
    if (!g.alive) {
      actions = mine(g) ? `<button class="btn btn-iris btn-sm" data-hatch="${g.id}">Hatch it</button>` : `<span class="egg-tag">Egg</span>`;
    } else if (state.attacker >= 0) {
      actions = state.attacker === g.id
        ? `<button class="btn btn-ghost btn-sm" data-cancel-fight>Cancel</button>`
        : `<button class="btn btn-iris btn-sm" data-fight-rival="${g.id}">Fight this one</button>`;
    } else {
      actions = (mine(g) ? `<button class="btn btn-dark btn-sm" data-fight="${g.id}">Send to fight</button>` : "") +
        `<button class="btn btn-ghost btn-sm${picked ? " on" : ""}" data-pick="${g.id}" aria-pressed="${picked}">${picked ? "Picked" : "Pick"}</button>`;
    }
    const parents = g.parentA >= 0 ? `child of ${esc(byId(g.parentA).name)} and ${esc(byId(g.parentB).name)}` : "founder";
    return `<div class="rung${picked ? " picked" : ""}${mine(g) ? " yours" : ""}" data-card="${g.id}">
      <span class="rank">${g.alive ? rank : ""}</span>
      <canvas data-portrait="${g.id}" title="Show in the dome"></canvas>
      <div class="who"><b>${esc(g.name)}</b><span>${g.temper}, gen ${g.gen}, ${parents}${mine(g) ? ", yours" : ""}</span></div>
      ${dna(g)}
      <div class="score"><b>${g.alive ? g.rating : "egg"}</b><span>${g.wins}W ${g.losses}L ${g.draws}D</span></div>
      <div class="acts">${actions}</div>
    </div>`;
  }).join("");
  grid.querySelectorAll<HTMLCanvasElement>("canvas[data-portrait]").forEach((cv) => portrait(cv, parseHex(byId(+cv.dataset.portrait!).genome)));
}

function renderTree() {
  const svg = $<SVGSVGElement & HTMLElement>("#tree");
  const gens = new Map<number, GnomeView[]>();
  for (const g of state.gnomes) gens.set(g.gen, [...(gens.get(g.gen) || []), g]);
  const rowH = 96, colW = 92;
  const maxRow = Math.max(...[...gens.values()].map((r) => r.length));
  const width = Math.max(640, maxRow * colW + 80);
  const height = gens.size * rowH + 30;
  const pos = new Map<number, { x: number; y: number }>();
  [...gens.keys()].sort((a, b) => a - b).forEach((gen, row) => {
    const items = gens.get(gen)!;
    items.forEach((g, i) => pos.set(g.id, { x: width / 2 + (i - (items.length - 1) / 2) * colW, y: 40 + row * rowH }));
  });
  let lines = "", nodes = "";
  for (const g of state.gnomes) {
    const p = pos.get(g.id)!;
    for (const parent of [g.parentA, g.parentB]) {
      if (parent < 0) continue;
      const q = pos.get(parent)!;
      lines += `<path d="M${q.x},${q.y} C${q.x},${(q.y + p.y) / 2} ${p.x},${(q.y + p.y) / 2} ${p.x},${p.y}" fill="none" stroke="#c3cdf0" stroke-width="1.5"/>`;
    }
    const muts = g.mutated.filter(Boolean).length;
    nodes += `<g class="node" data-node="${g.id}" style="cursor:pointer">
      ${muts ? `<circle cx="${p.x}" cy="${p.y}" r="${15 + muts * 2}" fill="url(#glow)"/>` : ""}
      <circle cx="${p.x}" cy="${p.y}" r="12" fill="hsl(${g.hue} 70% 74%)" stroke="#fff" stroke-width="3" ${g.alive ? "" : 'stroke-dasharray="3 3" opacity="0.6"'}/>
      <text x="${p.x}" y="${p.y + 30}" text-anchor="middle" font-size="12" font-weight="600" fill="#1a2240">${esc(g.name)}</text>
      <text x="${p.x}" y="${p.y + 45}" text-anchor="middle" font-size="11" fill="#626b8c">${g.alive ? g.rating : "egg"}</text>
    </g>`;
  }
  svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
  svg.setAttribute("width", String(width));
  svg.setAttribute("height", String(height));
  svg.innerHTML = `<defs><radialGradient id="glow"><stop offset="0.5" stop-color="#f0a43a" stop-opacity="0.45"/><stop offset="1" stop-color="#e04f8a" stop-opacity="0"/></radialGradient></defs>` +
    [...gens.keys()].sort((a, b) => a - b).map((gen, row) => `<text x="8" y="${44 + row * rowH}" font-size="12" fill="#8a92b0">Gen ${gen}</text>`).join("") + lines + nodes;
}

function renderRules() {
  const about: Record<string, string> = {
    hue: "Shell colour.",
    legs: "4 to 8 legs. More legs win tied bids.",
    size: "Bigger tank, slower recharge.",
    aggro: "How much energy it throws into each round.",
    guard: "How much it holds back when ahead.",
    mimic: "How much it copies the rival's last bid.",
    chaos: "How unpredictable its bids are.",
    grit: "How hard it pushes when behind.",
  };
  $("#gene-list").innerHTML = GeneNames.map((n) => `<dt>${n}</dt><dd>${about[n]}</dd>`).join("");
}

// ------------------------------------------------------------------ inspector

function showInspector(id: number) {
  const box = $("#inspector");
  if (id < 0 || !byId(id)) { box.hidden = true; dome.select(-1); return; }
  dome.select(id);
  const g = byId(id);
  const parents = g.parentA >= 0 ? `Child of ${esc(byId(g.parentA).name)} and ${esc(byId(g.parentB).name)}` : "Founder";
  box.innerHTML = `
    <h3>${esc(g.name)}</h3>
    <div class="sub">${g.temper}, gen ${g.gen}, rating ${g.rating}. ${parents}. Owner ${short(g.owner)}.</div>
    ${geneBars(g)}
    <div class="row">
      <button class="btn btn-ghost btn-sm" data-pick="${g.id}">${state.picks.includes(g.id) ? "Picked" : "Pick as parent"}</button>
      ${mine(g) && g.alive ? `<button class="btn btn-dark btn-sm" data-fight="${g.id}">Send to fight</button>` : ""}
      ${state.mode === "live" ? `<a class="btn btn-ghost btn-sm" href="${chain.gnowebLink(g.path)}" target="_blank" rel="noopener">Open realm</a>` : ""}
    </div>`;
  box.hidden = false;
}

// ------------------------------------------------------------------ wallet

async function ensureMe(): Promise<boolean> {
  if (state.me) return true;
  if (state.mode === "sim") {
    const id = sim!.adopt();
    state.me = SIM_ME;
    await load();
    toast(`Meet ${byId(id).name}, your gnome. Send it to fight to earn its first win.`);
    return true;
  }
  try {
    state.me = await chain.connect();
    render();
    return true;
  } catch (e: any) {
    toast(e.message || String(e), true);
    return false;
  }
}

// ------------------------------------------------------------------ fighting

async function startFight(attacker: number, rival: number) {
  state.attacker = -1;
  state.busy = true;
  renderPool();
  const a = byId(attacker), b = byId(rival);
  document.getElementById("dome")!.scrollIntoView({ behavior: "smooth", block: "center" });
  try {
    let seed: string;
    if (state.mode === "sim") {
      const id = sim!.clash(attacker, rival, state.me);
      seed = sim!.clashes.find((c) => c.id === id)!.seed;
    } else {
      toast("Confirm the fight in Adena");
      await chain.call(state.me, "Clash", [attacker, rival]);
      const recent = await chain.loadClashes(10);
      const rec = recent.find((c) => c.a === attacker && c.b === rival);
      if (!rec) throw new Error("The fight went through, but it is not readable yet. Refresh in a few seconds.");
      seed = rec.seed;
    }
    await replayFight(a, b, seed);
    await load();
  } catch (e: any) {
    toast(e.message || String(e), true);
  } finally {
    state.busy = false;
  }
}

async function replayFight(a: GnomeView, b: GnomeView, seed: string) {
  const panel = $("#fight");
  panel.hidden = false;
  $(".dome").classList.add("busy");
  const draw = (i: number, res: Result) => {
    const rows = res.rounds.map((r, k) => `<tr class="${k === i ? "now" : ""}" ${k > i ? 'style="opacity:.3"' : ""}>
      <td>Round ${k + 1}</td><td>${r.bidA}</td><td>${r.bidB}</td><td>${k <= i ? (r.winner === 1 ? esc(a.name) : r.winner === 2 ? esc(b.name) : "nobody") : ""}</td></tr>`).join("");
    const done = i >= res.rounds.length;
    const verdict = res.winner === 1 ? `${esc(a.name)} wins ${res.winsA}-${res.winsB}` : res.winner === 2 ? `${esc(b.name)} wins ${res.winsB}-${res.winsA}` : "A draw";
    panel.innerHTML = `<h3>${esc(a.name)} attacks ${esc(b.name)}</h3>
      <table><tr><th></th><th>${esc(a.name)}</th><th>${esc(b.name)}</th><th>Winner</th></tr>${rows}</table>
      ${done ? `<div class="verdict">${verdict}</div>` : ""}`;
  };
  await dome.playFight(a, b, seed, draw);
  setTimeout(() => { panel.hidden = true; $(".dome").classList.remove("busy"); }, 4000);
}

// ------------------------------------------------------------------ breeding

type Step = "idle" | "ticket" | "deploy" | "hatched";
let breedStep: Step = "idle";
let pendingChild = -1;

function togglePick(id: number) {
  const g = byId(id);
  if (!g.alive) return toast(`${g.name} has not hatched yet`, true);
  if (state.picks.includes(id)) state.picks = state.picks.filter((p) => p !== id);
  else state.picks = [...state.picks, id].slice(-2);
  $("#breed").hidden = state.picks.length === 0 && breedStep === "idle";
  breedStep = breedStep === "hatched" ? "idle" : breedStep;
  renderBreed();
  renderPool();
  if (dome.selected >= 0) showInspector(dome.selected);
}

function renderBreed() {
  const box = $("#breed");
  const [a, b] = state.picks.map(byId);
  const slot = (g?: GnomeView) => g
    ? `<div class="slot full"><canvas data-slot="${g.id}"></canvas><div><b>${esc(g.name)}</b>${g.temper}, ${g.wins} wins</div></div>`
    : `<div class="slot">Pick a parent from the list</div>`;
  let mix = "";
  if (a && b) {
    const ga = parseHex(a.genome), gb = parseHex(b.genome);
    mix = `<div class="mix">${GeneNames.map((n, i) => `<span>${n}</span><div class="bar"><i style="width:${(ga[i] / 255) * 100}%"></i></div><span class="vs">or</span><div class="bar"><i style="width:${(gb[i] / 255) * 100}%"></i></div>`).join("")}</div>`;
  }
  const problems: string[] = [];
  for (const g of [a, b]) if (g && g.wins === 0) problems.push(`${g.name} needs a win first`);
  const fee = state.stats?.breedFee ?? 100_000;
  const steps = [
    ["ticket", `Pay the ${gnot(fee)} stud fee and get a birth ticket`],
    ["deploy", "Deploy the child's own realm under your address"],
    ["hatched", "It claims its ticket and hatches in the dome"],
  ];
  const order: Step[] = ["idle", "ticket", "deploy", "hatched"];
  const at = order.indexOf(breedStep);
  box.innerHTML = `<button class="close" aria-label="Close" data-close-breed>×</button>
    <h3>Breed</h3>
    <p class="sub">Genes come from either parent or a blend, then may mutate. The fee goes to the parents' owners.</p>
    <div class="parents">${slot(a)}${slot(b)}</div>
    ${mix}
    ${breedStep === "idle" ? `<label class="field">Name the child<input id="child-name" maxlength="18" placeholder="Bramble" autocomplete="off"></label>` : ""}
    <ol class="steps">${steps.map(([k, label], i) => {
      const cls = at > i + 1 || breedStep === "hatched" ? "done" : at === i + 1 ? "now" : "";
      return `<li class="${cls}"><i>${cls === "done" ? "✓" : i + 1}</i>${label}</li>`;
    }).join("")}</ol>
    ${problems.length ? `<p class="sub">${problems.map(esc).join(". ")}.</p>` : ""}
    <div class="row">${breedStep === "idle"
      ? `<button class="btn btn-iris" data-breed ${!a || !b || problems.length || state.busy ? "disabled" : ""}>Breed for ${gnot(fee)}</button>`
      : breedStep === "deploy"
        ? `<button class="btn btn-iris" data-hatch="${pendingChild}" ${state.busy ? "disabled" : ""}>Deploy and hatch</button>`
        : breedStep === "hatched"
          ? `<button class="btn btn-ghost" data-close-breed>Done</button>`
          : `<button class="btn btn-iris" disabled>Waiting for the chain</button>`}</div>`;
  box.querySelectorAll<HTMLCanvasElement>("canvas[data-slot]").forEach((cv) => portrait(cv, parseHex(byId(+cv.dataset.slot!).genome)));
}

async function doBreed() {
  if (!(await ensureMe())) return;
  const [a, b] = state.picks;
  const name = ($<HTMLInputElement>("#child-name")?.value || "").trim();
  state.busy = true;
  breedStep = "ticket";
  renderBreed();
  try {
    await dome.courtship(a, b);
    if (state.mode === "sim") {
      pendingChild = sim!.breed(a, b, name, state.me);
    } else {
      toast("Confirm the stud fee in Adena");
      await chain.call(state.me, "Breed", [a, b, name], state.stats!.breedFee);
      const all = await chain.loadGnomes();
      const egg = all.filter((g) => g.owner === state.me && !g.alive).sort((x, y) => y.id - x.id)[0];
      if (!egg) throw new Error("The ticket was paid, but the egg is not readable yet. Refresh in a few seconds.");
      pendingChild = egg.id;
    }
    breedStep = "deploy";
    await load();
    toast(`${byId(pendingChild).name} is an egg. Deploy its realm to hatch it.`);
  } catch (e: any) {
    breedStep = "idle";
    toast(e.message || String(e), true);
  } finally {
    state.busy = false;
    renderBreed();
  }
}

async function doHatch(id: number) {
  if (!(await ensureMe())) return;
  const g = byId(id);
  state.busy = true;
  $("#breed").hidden = false;
  pendingChild = id;
  breedStep = "deploy";
  renderBreed();
  try {
    if (state.mode === "sim") {
      sim!.claim(id);
    } else {
      toast(`Confirm the deploy of ${g.path.split("/").pop()} in Adena`);
      await chain.addPackage(state.me, g.path, gnomeFiles(id, g.path, chain.CONFIG.arena));
    }
    breedStep = "hatched";
    state.picks = [];
    await load();
    toast(`${g.name} hatched. It lives at its own realm now.`);
  } catch (e: any) {
    toast(e.message || String(e), true);
  } finally {
    state.busy = false;
    renderBreed();
  }
}

// ------------------------------------------------------------------ events

document.addEventListener("click", async (e) => {
  const el = (e.target as HTMLElement).closest<HTMLElement>("[data-pick],[data-fight],[data-fight-rival],[data-cancel-fight],[data-breed],[data-hatch],[data-close-breed],[data-filter],[data-node],[data-card]");
  if (!el) return;
  const d = el.dataset;
  if (d.pick) return togglePick(+d.pick);
  if (d.fight) {
    if (!(await ensureMe())) return;
    state.attacker = +d.fight;
    renderPool();
    document.getElementById("pool")!.scrollIntoView({ behavior: "smooth" });
    return toast(`Pick a rival for ${byId(+d.fight).name}`);
  }
  if (d.fightRival) return startFight(state.attacker, +d.fightRival);
  if ("cancelFight" in d) { state.attacker = -1; return renderPool(); }
  if ("breed" in d) return doBreed();
  if (d.hatch) return doHatch(+d.hatch);
  if ("closeBreed" in d) {
    $("#breed").hidden = true;
    state.picks = [];
    breedStep = "idle";
    return renderPool();
  }
  if (d.filter) {
    state.filter = d.filter;
    document.querySelectorAll("[data-filter]").forEach((b) => {
      b.classList.toggle("on", b === el);
      b.setAttribute("aria-selected", String(b === el));
    });
    return renderPool();
  }
  if (d.node) {
    document.getElementById("dome")!.scrollIntoView({ behavior: "smooth", block: "center" });
    return showInspector(+d.node);
  }
  if (d.card && (e.target as HTMLElement).tagName === "CANVAS") return showInspector(+d.card);
});

$("#connect").addEventListener("click", () => ensureMe());

// ------------------------------------------------------------------ the crawler

/** One spider crawls in over the page and drops into the dome. Plays once. */
function crawlIn() {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const cv = $<HTMLCanvasElement>("#crawler");
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  cv.width = innerWidth * dpr;
  cv.height = innerHeight * dpr;
  const ctx = cv.getContext("2d")!;
  ctx.scale(dpr, dpr);
  const first = state.gnomes.find((g) => g.alive);
  if (!first) return;
  const sp = new Spider(-1, parseHex(first.genome), innerWidth + 60, 120, innerWidth < 700 ? 0.8 : 1.15);
  sp.heading = Math.PI * 0.85;
  sp.baseSpeed = 150;
  const h1 = document.querySelector("h1")!.getBoundingClientRect();
  const domeBox = $("#dome-canvas").getBoundingClientRect();
  const path = [
    { x: h1.right - 40, y: h1.top + 10 },
    { x: h1.left + h1.width * 0.45, y: h1.bottom - 8 },
    { x: domeBox.left + domeBox.width / 2, y: Math.min(innerHeight - 40, domeBox.top + 40) },
  ];
  let i = 0, last = performance.now(), fade = 1;
  const step = (t: number) => {
    const dt = Math.min(0.05, (t - last) / 1000);
    last = t;
    if (i < path.length) {
      sp.target = path[i];
      if (Math.hypot(sp.x - path[i].x, sp.y - path[i].y) < 18) i++;
    } else {
      fade -= dt * 1.6;
      sp.alpha = Math.max(0, fade);
    }
    sp.update(dt, t);
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    sp.draw(ctx);
    if (fade > 0 && window.scrollY < 200) requestAnimationFrame(step);
    else ctx.clearRect(0, 0, innerWidth, innerHeight);
  };
  setTimeout(() => requestAnimationFrame(step), 500);
}

// ------------------------------------------------------------------ go

renderRules();
boot().then(crawlIn).catch((e) => toast(String(e), true));
