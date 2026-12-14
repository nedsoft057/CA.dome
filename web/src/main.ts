import "./style.css";
import { Dome } from "./dome";
import { portrait, coreColor } from "./spider";
import { GeneNames, parseHex, type Result } from "./genes";
import { SimArena, SIM_ME } from "./sim";
import { gnomeFiles } from "./template";
import { statsFor, ZERO } from "./combat";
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
  source: "rpc" as "rpc" | "gnoweb" | "snapshot",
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
    const snap = await chain.loadDome();
    state.gnomes = snap.gnomes;
    // the fight log only comes through the RPC; keep the last one we saw
    if (snap.source === "rpc" || !state.clashes.length) state.clashes = snap.clashes;
    state.stats = snap.stats;
    state.source = snap.source;
  } else {
    state.gnomes = sim!.gnomes.map((g) => ({ ...g }));
    state.clashes = [...sim!.clashes].reverse().slice(0, 40);
    state.stats = sim!.stats();
  }
  render();
}

let lastRead = 0; // when chain data was last read successfully

function showOffline(first: boolean) {
  const mode = $("#mode");
  mode.className = "mode sim";
  const t = lastRead ? new Date(lastRead).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "";
  mode.innerHTML = first
    ? `<i></i>Connecting to Onyx…`
    : `<i></i>Onyx RPC isn't answering. Showing chain data read at ${t}, retrying`;
  if (first) $("#kicker").textContent = "Connecting to Gno.land…";
}

async function liveLoad() {
  try {
    await load();
    lastRead = Date.now();
  } catch (e) {
    console.warn("Onyx RPC unreachable", e);
    showOffline(!lastRead);
  }
}

async function boot() {
  if (chain.CONFIG.arena) {
    // Live site: only ever show chain data. If the RPC is down, say so and keep trying.
    state.mode = "live";
    ($("#link-arena") as HTMLAnchorElement).href = chain.gnowebLink(chain.CONFIG.arena);
    $("#genes-path").textContent = chain.CONFIG.genes.replace(/^gno\.land\//, "") || "p/genes";
    showOffline(true);
    await liveLoad();
    while (!lastRead) {
      await new Promise((r) => setTimeout(r, 8000));
      await liveLoad();
    }
    setInterval(() => !state.busy && liveLoad(), 15_000);
    return;
  }
  // Local development without an arena configured: a clearly labelled preview.
  state.mode = "sim";
  sim = new SimArena();
  ($("#link-arena") as HTMLAnchorElement).href = "https://github.com/nedsoft057/CA.dome/tree/main/gno";
  await load();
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
    ? state.source === "snapshot"
      ? `<i></i>Onyx is down right now. Showing the dome as last read from ${esc(chain.CONFIG.chainId)} on 14 Dec`
      : state.source === "gnoweb"
      ? `<i></i>Live on ${esc(chain.CONFIG.chainId)}, read through gnoweb while the public RPC is down`
      : `<i></i>Live on ${esc(chain.CONFIG.chainId)}`
    : `<i></i>Preview dome, chain rules running in your browser`;
  $("#kicker").textContent = state.mode === "live" ? `Live on Gno.land, ${chain.CONFIG.chainId}` : "Gnome Tavern build, Gno.land";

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
  btn.textContent = state.me ? short(state.me) : state.mode !== "live" ? "Adopt a gnome" : !chain.hasAdena() && chain.isPhone() ? "Play on desktop" : "Connect Adena";

  dome.sync(state.gnomes, state.me);
  renderCards();
  renderLog();
  renderPool();
  renderTree();
  if (dome.selected >= 0) showInspector(dome.selected);
  if (!$("#breed").hidden) renderBreed();
}

/** Four live highlights above the dome, like the agent cards on a trading desk. */
function renderCards() {
  const alive = state.gnomes.filter((g) => g.alive);
  if (!alive.length) return;
  const champ = [...alive].sort((a, b) => b.rating - a.rating)[0];
  const newest = [...alive].sort((a, b) => b.bornAt - a.bornAt || b.id - a.id)[0];
  const mutant = [...state.gnomes].filter((g) => g.mutated.some(Boolean)).sort((a, b) => b.id - a.id)[0];
  const deepest = [...alive].sort((a, b) => b.gen - a.gen || b.rating - a.rating)[0];
  const card = (g: GnomeView | undefined, label: string, detail: string) => g
    ? `<button class="hl" data-node="${g.id}"><canvas data-portrait="${g.id}"></canvas><div><small>${label}</small><b>${esc(g.name)}</b><span>${detail}</span></div></button>`
    : "";
  const muts = mutant ? mutant.mutated.map((v, i) => (v ? GeneNames[i] : "")).filter(Boolean).join(", ") : "";
  $("#cards").innerHTML =
    card(champ, "Champion", `${champ.rating} rating, ${champ.wins} wins`) +
    card(newest, "Newest hatch", `gen ${newest.gen}, ${newest.parentA >= 0 ? `of ${esc(byId(newest.parentA).name)}` : "founder"}`) +
    card(mutant, "Latest mutation", muts ? `new ${muts}` : "") +
    card(deepest, "Deepest bloodline", `generation ${deepest.gen}`);
  $("#cards").querySelectorAll<HTMLCanvasElement>("canvas[data-portrait]").forEach((cv) => portrait(cv, parseHex(byId(+cv.dataset.portrait!).genome)));
}

/** Recent chain events, newest first: fights and hatches with their block heights. */
let lastTopEvent = "";
function renderLog() {
  type Ev = { h: number; text: string; clash?: number };
  const evs: Ev[] = [];
  for (const c of state.clashes.slice(0, 12)) {
    const a = byId(c.a), b = byId(c.b);
    if (!a || !b) continue;
    const w = c.winner === c.a ? a : c.winner === c.b ? b : null;
    evs.push({ clash: c.id, h: c.height, text: w ? `${esc(w.name)} beat ${esc((w === a ? b : a).name)}` : `${esc(a.name)} drew ${esc(b.name)}` });
  }
  for (const g of state.gnomes) {
    if (g.parentA >= 0 && g.alive) evs.push({ h: g.bornAt, text: `${esc(g.name)} hatched, gen ${g.gen}` });
    if (!g.alive) evs.push({ h: g.ticketAt, text: `${esc(g.name)} ticket issued` });
  }
  evs.splice(0, evs.length, ...evs.filter((e) => e.h > 0));
  evs.sort((x, y) => y.h - x.h);
  const top = evs[0] ? evs[0].h + evs[0].text : "";
  $("#log").innerHTML = evs.slice(0, 6).map((e, i) => `<li class="${i === 0 && top !== lastTopEvent && lastTopEvent ? "new" : ""}${e.clash ? " fight" : ""}" ${e.clash ? `data-replay="${e.clash}" title="Replay this fight"` : ""}><em>#${e.h}</em><b>${e.text}</b>${e.clash ? `<i>replay</i>` : ""}</li>`).join("");
  lastTopEvent = top;
  const height = Math.max(0, ...evs.map((e) => e.h));
  const realms = state.gnomes.filter((g) => g.alive).length;
  $("#hud").innerHTML = `<span>block <b>${height ? "#" + height : "–"}</b></span><span>gnome realms <b>${realms}</b></span><span>eggs <b>${state.gnomes.length - realms}</b></span>`;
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
  return `<div class="dna" aria-label="Genes: ${GeneNames.map((n, i) => `${n} ${genome[i]}`).join(", ")}">${genome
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
      actions = mine(g) ? `<button class="btn btn-amber btn-sm" data-hatch="${g.id}">Hatch it</button>` : `<span class="egg-tag">Egg, not hatched</span>`;
    } else if (state.attacker >= 0) {
      actions = state.attacker === g.id
        ? `<button class="btn btn-line btn-sm" data-cancel-fight>Cancel</button>`
        : `<button class="btn btn-amber btn-sm" data-fight-rival="${g.id}">Fight this one</button>`;
    } else {
      actions = (mine(g) ? `<button class="btn btn-light btn-sm" data-fight="${g.id}">Fight</button>` : "") +
        `<button class="btn btn-line btn-sm${picked ? " on" : ""}" data-pick="${g.id}" aria-pressed="${picked}">${picked ? "Parent" : "Breed"}</button>`;
    }
    const parents = g.parentA >= 0 ? `child of ${esc(byId(g.parentA).name)} and ${esc(byId(g.parentB).name)}` : "founder";
    return `<div class="rung${picked ? " picked" : ""}" data-card="${g.id}">
      <span class="rank">${g.alive ? String(rank).padStart(2, "0") : ""}</span>
      <canvas data-portrait="${g.id}" title="Show in the dome"></canvas>
      <div class="who"><b>${esc(g.name)}${mine(g) ? '<span class="you">yours</span>' : ""}</b><span>${g.temper}, gen ${g.gen}, ${parents}</span></div>
      <span class="genome" title="Genome">0x${g.genome}</span>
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
      lines += `<path d="M${q.x},${q.y} C${q.x},${(q.y + p.y) / 2} ${p.x},${(q.y + p.y) / 2} ${p.x},${p.y}" fill="none" stroke="rgba(244,242,238,0.14)" stroke-width="1.2"/>`;
    }
    const muts = g.mutated.filter(Boolean).length;
    nodes += `<g class="node" data-node="${g.id}" style="cursor:pointer">
      ${muts ? `<circle cx="${p.x}" cy="${p.y}" r="${15 + muts * 2}" fill="url(#glow)"/>` : ""}
      <circle cx="${p.x}" cy="${p.y}" r="9" fill="#141416" stroke="rgba(244,242,238,0.25)" stroke-width="1" ${g.alive ? "" : 'stroke-dasharray="2 3"'}/>
      <circle cx="${p.x}" cy="${p.y}" r="3.5" fill="${coreColor(parseHex(g.genome))}"/>
      <text x="${p.x}" y="${p.y + 28}" text-anchor="middle" font-size="12" font-weight="500" fill="#f4f2ee">${esc(g.name)}</text>
      <text x="${p.x}" y="${p.y + 43}" text-anchor="middle" font-size="11" fill="rgba(244,242,238,0.4)" font-family="Geist Mono, monospace">${g.alive ? g.rating : "egg"}</text>
    </g>`;
  }
  svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
  svg.setAttribute("width", String(width));
  svg.setAttribute("height", String(height));
  svg.innerHTML = `<defs><radialGradient id="glow"><stop offset="0.3" stop-color="#ff9f2e" stop-opacity="0.5"/><stop offset="1" stop-color="#ff9f2e" stop-opacity="0"/></radialGradient></defs>` +
    [...gens.keys()].sort((a, b) => a - b).map((gen, row) => `<text x="8" y="${44 + row * rowH}" font-size="11" fill="rgba(244,242,238,0.35)" font-family="Geist Mono, monospace">Gen ${gen}</text>`).join("") + lines + nodes;
}

function renderRules() {
  const k = (t: string) => `<span class="k">${t}</span>`, n = (t: string | number) => `<span class="n">${t}</span>`;
  const c = (t: string) => `<span class="c">// ${t}</span>`, id = (t: string) => `<span class="id">${t}</span>`;
  $("#code").innerHTML = [
    `${k("package")} ${id("genes")}`,
    ``,
    `${c("A genome is 8 bytes. 3 shape the body, 5 shape the mind.")}`,
    `${k("const")} (`,
    `  ${id("HUE")}   ${c("core colour")}`,
    `  ${id("LEGS")}  ${c("4 to 8 legs, ties go to more legs")}`,
    `  ${id("SIZE")}  ${c("bigger tank, slower recharge")}`,
    `  ${id("AGGRO")} ${c("energy thrown into each round")}`,
    `  ${id("GUARD")} ${c("holds back when ahead")}`,
    `  ${id("MIMIC")} ${c("copies the rival's last bid")}`,
    `  ${id("CHAOS")} ${c("how unpredictable it bids")}`,
    `  ${id("GRIT")}  ${c("pushes harder when behind")}`,
    `)`,
    ``,
    `${k("const")} (`,
    `  ${id("MutateOdds")} = ${n(6)}   ${c("1 in 6 genes drift")}`,
    `  ${id("LeapOdds")}   = ${n(48)}  ${c("1 in 48 jump to anything")}`,
    `  ${id("DriftMax")}   = ${n(28)}`,
    `  ${id("Rounds")}     = ${n(5)}`,
    `  ${id("ToWin")}      = ${n(3)}`,
    `)`,
    ``,
    `${k("func")} ${id("Breed")}(a, b ${id("Genome")}, seed ${k("string")}) ${id("Birth")}`,
    `${k("func")} ${id("Clash")}(a, b ${id("Genome")}, seed ${k("string")}) ${id("Result")}`,
  ].join("\n");
}

// ------------------------------------------------------------------ inspector

function statBars(g: GnomeView) {
  const st = earned(g);
  const row = (n: string, v: number, max: number) => `<span>${n}</span><div class="bar earned"><i style="width:${(v / max) * 100}%"></i></div><em>+${v}</em>`;
  return `<div class="earned-head">Earned in fights, not inherited</div><div class="genes">${row("stamina", st.stamina, 40)}${row("recovery", st.recovery, 10)}${row("power", st.power, 12)}</div>`;
}

function showInspector(id: number) {
  const box = $("#inspector");
  if (id < 0 || !byId(id)) { box.hidden = true; dome.select(-1); return; }
  dome.select(id);
  const g = byId(id);
  const parents = g.parentA >= 0 ? `Child of ${esc(byId(g.parentA).name)} and ${esc(byId(g.parentB).name)}` : "Founder";
  box.innerHTML = `
    <h3><span class="core-dot" style="background:${coreColor(parseHex(g.genome))};box-shadow:0 0 12px ${coreColor(parseHex(g.genome))}"></span>${esc(g.name)}</h3>
    <div class="sub">${g.temper}, gen ${g.gen}, rating ${g.rating}. ${parents}. Owner ${short(g.owner)}.</div>
    ${geneBars(g)}
    ${statBars(g)}
    <div class="row">
      <button class="btn btn-line btn-sm" data-pick="${g.id}">${state.picks.includes(g.id) ? "Picked" : "Pick as parent"}</button>
      ${mine(g) && g.alive ? `<button class="btn btn-light btn-sm" data-fight="${g.id}">Send to fight</button>` : ""}
      ${state.mode === "live" ? `<a class="btn btn-line btn-sm" href="${chain.gnowebLink(g.path)}" target="_blank" rel="noopener">Open realm</a>` : ""}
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
    if (e.message === "PHONE") openPhoneSheet();
    else toast(e.message || String(e), true);
    return false;
  }
}

/** On phones there is no Adena, so explain once and make the link easy to move to a laptop. */
function openPhoneSheet() {
  const sheet = $("#phone-sheet");
  sheet.hidden = false;
  sheet.innerHTML = `<button class="close" aria-label="Close" data-close-sheet>×</button>
    <h3>Play from a laptop</h3>
    <p>Fighting and breeding are signed with Adena, Gno.land's wallet. It's a browser extension, so it only runs in Chrome, Brave or Firefox on a computer.</p>
    <p>Everything else works here: watch the dome, follow the ladder, read every gnome's genes.</p>
    <div class="row">
      <button class="btn btn-amber" data-copy-link>Copy the link</button>
      <a class="btn btn-line" href="https://adena.app" target="_blank" rel="noopener">About Adena</a>
    </div>`;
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
    let sa = ZERO, sb = ZERO;
    if (state.mode === "sim") {
      const id = sim!.clash(attacker, rival, state.me);
      seed = sim!.clashes.find((c) => c.id === id)!.seed;
    } else {
      toast("Confirm the fight in Adena");
      const before = state.stats?.clashes ?? 0;
      await chain.call(state.me, "Clash", [attacker, rival]);
      // public RPC nodes can lag a few seconds behind each other
      let rec: ClashView | undefined;
      for (let i = 0; i < 12 && !rec; i++) {
        const recent = await chain.loadClashes(10).catch(() => []);
        rec = recent.find((c) => c.a === attacker && c.b === rival && c.id > before);
        if (!rec) await sleep(2500);
      }
      if (!rec) throw new Error("The fight is on chain but the RPC hasn't caught up. It will appear in the log shortly.");
      seed = rec.seed;
      if (rec.statsA) sa = rec.statsA;
      if (rec.statsB) sb = rec.statsB;
    }
    await replayFight(a, b, seed, sa, sb);
    await load();
  } catch (e: any) {
    toast(e.message || String(e), true);
  } finally {
    state.busy = false;
  }
}

/** What a gnome has earned by fighting: from the chain when it says, otherwise from its record. */
function earned(g: GnomeView) {
  if (g.stamina !== undefined) return { stamina: g.stamina, recovery: g.recovery ?? 0, power: g.power ?? 0 };
  return statsFor(g.wins + g.losses + g.draws, g.wins);
}

async function replayFight(a: GnomeView, b: GnomeView, seed: string, sa = ZERO, sb = ZERO) {
  const panel = $("#fight");
  // the fight plays full screen in the dome; the scorecard shows when it's over
  panel.hidden = true;

  const draw = (i: number, res: Result) => {
    const rows = res.rounds.map((r, k) => `<tr class="${k === i ? "now" : ""}" ${k > i ? 'style="opacity:.3"' : ""}>
      <td>Round ${k + 1}</td><td>${r.bidA}</td><td>${r.bidB}</td><td>${k <= i ? (r.winner === 1 ? esc(a.name) : r.winner === 2 ? esc(b.name) : "nobody") : ""}</td></tr>`).join("");
    const done = i >= res.rounds.length;
    const verdict = res.winner === 1 ? `${esc(a.name)} wins ${res.winsA}-${res.winsB}` : res.winner === 2 ? `${esc(b.name)} wins ${res.winsB}-${res.winsA}` : "A draw";
    panel.innerHTML = `<h3>${esc(a.name)} attacks ${esc(b.name)}</h3>
      <table><tr><th></th><th>${esc(a.name)}</th><th>${esc(b.name)}</th><th>Winner</th></tr>${rows}</table>
      ${done ? `<div class="verdict">${verdict}</div>` : ""}`;
  };
  const stage = document.querySelector(".stage");
  stage?.classList.add("fighting");
  try { await dome.playFight(a, b, seed, draw, sa, sb); } finally { stage?.classList.remove("fighting"); }
  panel.hidden = false;
  setTimeout(() => (panel.hidden = true), 6000);
}

// ------------------------------------------------------------------ breeding

type Step = "idle" | "ticket" | "deploy" | "activating" | "hatched";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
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
  const at = breedStep === "activating" ? 3 : order.indexOf(breedStep);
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
      ? `<button class="btn btn-amber" data-breed ${!a || !b || problems.length || state.busy ? "disabled" : ""}>Breed for ${gnot(fee)}</button>`
      : breedStep === "deploy"
        ? `<button class="btn btn-amber" data-hatch="${pendingChild}" ${state.busy ? "disabled" : ""}>Deploy and hatch</button>`
        : breedStep === "activating"
          ? `<button class="btn btn-amber" disabled>Onyx is activating the realm…</button>`
          : breedStep === "hatched"
          ? `<button class="btn btn-line" data-close-breed>Done</button>`
          : `<button class="btn btn-amber" disabled>Waiting for the chain</button>`}</div>`;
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
      const before = state.gnomes.length;
      await chain.call(state.me, "Breed", [a, b, name], state.stats!.breedFee);
      let egg: GnomeView | undefined;
      for (let i = 0; i < 12 && !egg; i++) {
        const all = await chain.loadGnomes().catch(() => [] as GnomeView[]);
        egg = all.filter((g) => g.owner === state.me && !g.alive && g.id >= before).sort((x, y) => y.id - x.id)[0];
        if (!egg) await sleep(2500);
      }
      if (!egg) throw new Error("The ticket is paid. Your egg will show under Eggs once the RPC catches up.");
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
      // Onyx type-checks new code before switching it on. The child claims its
      // ticket the moment its realm is activated, usually within a minute or two.
      breedStep = "activating";
      renderBreed();
      toast(`${g.name}'s realm is deployed. Onyx is activating it, usually within a couple of minutes.`);
      let alive = false;
      for (let i = 0; i < 72 && !alive; i++) {
        await sleep(5000);
        alive = (await chain.loadGnomes().catch(() => [] as GnomeView[])).some((x) => x.id === id && x.alive);
      }
      if (!alive) throw new Error("The realm is deployed but not activated yet. It will hatch on its own; check Eggs later.");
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
  const el = (e.target as HTMLElement).closest<HTMLElement>("[data-replay],[data-close-sheet],[data-copy-link],[data-pick],[data-fight],[data-fight-rival],[data-cancel-fight],[data-breed],[data-hatch],[data-close-breed],[data-filter],[data-node],[data-card]");
  if (!el) return;
  const d = el.dataset;
  if (d.replay) {
    const c = state.clashes.find((x) => x.id === +d.replay!);
    if (!c || state.busy) return;
    state.busy = true;
    document.getElementById("dome")!.scrollIntoView({ behavior: "smooth", block: "center" });
    try { await replayFight(byId(c.a), byId(c.b), c.seed, c.statsA ?? ZERO, c.statsB ?? ZERO); } finally { state.busy = false; }
    return;
  }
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
  if ("closeSheet" in d) { $("#phone-sheet").hidden = true; return; }
  if ("copyLink" in d) {
    try { await navigator.clipboard.writeText(location.origin); el.textContent = "Link copied"; } catch { el.textContent = location.host; }
    return;
  }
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

// ------------------------------------------------------------------ go

renderRules();
boot().catch((e) => toast(String(e), true));
