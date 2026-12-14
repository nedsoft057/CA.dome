// GET /api/dome: the whole dome as JSON, read from Gno.land.
//
// The public Onyx RPC drops out for minutes at a time several times a day.
// So this route tries the RPC first (full data, fight log included) and, if
// that fails, reads the same arena through gnoweb, Gno's own web explorer,
// which serves each realm's Render() output as raw markdown. Both are real
// chain state. Nothing here is ever made up.

const RPC = process.env.VITE_RPC || "https://rpc.latest.testnets.gno.land";
const GNOWEB = process.env.VITE_GNOWEB || "https://onyx.testnets.gno.land";
const ARENA = process.env.VITE_ARENA || "gno.land/r/g1j7tjsvzqyvdzp55nlgphmmh23gq2y73t9p26d2/thedome3";
const GENES = ["hue", "legs", "size", "aggro", "guard", "mimic", "chaos", "grit"];

async function timed(url: string, init: RequestInit = {}, ms = 4500) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: ctl.signal });
  } finally {
    clearTimeout(t);
  }
}

// ---------------------------------------------------------------- RPC path

async function qeval(expr: string): Promise<string> {
  const res = await timed(RPC, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0", id: 1, method: "abci_query",
      params: { path: "vm/qeval", data: Buffer.from(`${ARENA}.${expr}`).toString("base64") },
    }),
  });
  if (!res.ok) throw new Error(`rpc ${res.status}`);
  const body = await res.json();
  const base = body?.result?.response?.ResponseBase;
  if (!base || base.Error) throw new Error(base?.Log || "rpc query failed");
  const raw = Buffer.from(base.Data || "", "base64").toString("utf8");
  const m = raw.match(/^\("([\s\S]*)" string\)/);
  return m ? JSON.parse(`"${m[1]}"`) : raw;
}

async function fromRpc() {
  const stats = JSON.parse(await qeval("StatsJSON()"));
  const gnomes: any[] = [];
  for (let from = 0; from < stats.gnomes; from += 50) gnomes.push(...JSON.parse(await qeval(`GnomesJSON(${from}, 50)`)));
  const clashes = JSON.parse(await qeval("ClashesJSON(40)"));
  return { source: "rpc", stats, gnomes, clashes };
}

// ---------------------------------------------------------------- gnoweb path

async function md(path: string) {
  const res = await timed(`${GNOWEB}/${ARENA.replace(/^gno\.land\//, "")}${path}`, { headers: { accept: "text/markdown" } }, 8000);
  if (!res.ok) throw new Error(`gnoweb ${res.status}`);
  return res.text();
}

async function fromGnoweb() {
  const home = await md("");
  const [, total, clashes] = home.match(/\*\*(\d+)\*\* gnomes · \*\*(\d+)\*\* clashes/) || [];
  if (!total) throw new Error("unexpected arena page");
  const rows = new Map<number, { wins: number; losses: number; draws: number; alive: boolean }>();
  for (const m of home.matchAll(/^\| (\d+) \| \[[^\]]*\]\([^)]*\) \| \w+ \| \d+ \| -?\d+ \| (\d+)-(\d+)-(\d+) \| \d+ \| (\w+) \|$/gm)) {
    rows.set(+m[1], { wins: +m[2], losses: +m[3], draws: +m[4], alive: m[5] === "alive" });
  }
  const ids = Array.from({ length: +total }, (_, i) => i);
  const pages = await Promise.all(ids.map((id) => md(`:gnome/${id}`)));
  const names = pages.map((p) => (p.match(/^# (.+)$/m) || [])[1] || "");
  const gnomes = pages.map((p, id) => {
    const head = p.match(/Gnome #\d+ · generation (\d+) · (\w+)/) || [];
    const parents = [...p.matchAll(/\[([^\]]+)\]\([^)]*:gnome\/(\d+)\)/g)].map((m) => +m[2]);
    const genome: number[] = [], fromA: number[] = [], blended: number[] = [], mutated: number[] = [];
    for (const g of GENES) {
      const m = p.match(new RegExp(`^\\| ${g} \\| (\\d+) \\| (.+?) \\|$`, "m"));
      const v = m ? +m[1] : 0, from = m ? m[2] : "";
      genome.push(v);
      mutated.push(+(from === "**mutation**"));
      blended.push(+(from === "both"));
      fromA.push(+(parents.length === 2 && from === names[parents[0]]));
    }
    const rating = +((p.match(/Rating \*\*(\d+)\*\*/) || [])[1] || 1000);
    const children = +((p.match(/(\d+) children/) || [])[1] || 0);
    const path = (p.match(/Lives at `([^`]+)`/) || [])[1] || "";
    const row = rows.get(id) || { wins: 0, losses: 0, draws: 0, alive: true };
    const sz = genome[2];
    const temper = head[2] || "";
    return {
      id, name: names[id], genome: genome.map((b) => b.toString(16).padStart(2, "0")).join(""), temper,
      legs: 4 + Math.trunc((genome[1] * 5) / 256), energy: 70 + Math.trunc((sz * 40) / 255), hue: Math.trunc((genome[0] * 360) / 256),
      gen: +(head[1] || 0), parentA: parents.length === 2 ? parents[0] : -1, parentB: parents.length === 2 ? parents[1] : -1,
      fromA, blended, mutated, owner: path.split("/")[2] || "", path, alive: row.alive, rating,
      wins: row.wins, losses: row.losses, draws: row.draws, children, earned: 0,
      ticketAt: 0, bornAt: 0, lastClash: 0, lastBreed: 0, // block heights only come through the RPC
    };
  });
  const alive = gnomes.filter((g) => g.alive).length;
  const generations = Math.max(0, ...gnomes.map((g) => g.gen)) + 1;
  return {
    source: "gnoweb",
    stats: { gnomes: +total, alive, generations, clashes: +clashes, breedFee: 100000, breedCooldown: 20, clashCooldown: 3, admin: "" },
    gnomes,
    clashes: [], // the fight log is only exposed through the RPC
  };
}

import { SNAPSHOT } from "./_snapshot.js";

export default async function handler(_req: any, res: any) {
  if (!ARENA) return res.status(500).json({ error: "VITE_ARENA is not set" });
  let data: any;
  try {
    data = await fromRpc();
  } catch (rpcErr) {
    try {
      data = await fromGnoweb();
    } catch (webErr) {
      // Onyx is fully down: show the last state read from the chain, labelled as such
      res.setHeader("Cache-Control", "public, s-maxage=30");
      return res.status(200).json({ ...SNAPSHOT, at: Date.now(), offline: { rpc: String(rpcErr), gnoweb: String(webErr) } });
    }
  }
  data.at = Date.now();
  // Cache briefly at Vercel's edge so a crowd of judges doesn't hammer Onyx.
  res.setHeader("Cache-Control", "public, s-maxage=10, stale-while-revalidate=300");
  return res.status(200).json(data);
}
