// Talking to Gno.land: free reads through vm/qeval, writes through Adena.

export const CONFIG = {
  rpc: import.meta.env.VITE_RPC || "https://rpc.onyx.testnets.gno.land:443",
  chainId: import.meta.env.VITE_CHAIN_ID || "onyx-1",
  arena: import.meta.env.VITE_ARENA || "", // e.g. gno.land/r/g1.../gnodome
  genes: import.meta.env.VITE_GENES || "",
  gnoweb: import.meta.env.VITE_GNOWEB || "https://onyx.testnets.gno.land",
};

export interface GnomeView {
  id: number;
  name: string;
  genome: string;
  temper: string;
  legs: number;
  energy: number;
  hue: number;
  gen: number;
  parentA: number;
  parentB: number;
  fromA: number[];
  blended: number[];
  mutated: number[];
  owner: string;
  path: string;
  alive: boolean;
  rating: number;
  wins: number;
  losses: number;
  draws: number;
  children: number;
  earned: number;
  ticketAt: number;
  bornAt: number;
  lastClash: number;
  lastBreed: number;
  /** earned in fights, never inherited */
  stamina?: number;
  recovery?: number;
  power?: number;
}

export interface ClashView {
  id: number;
  a: number;
  b: number;
  seed: string;
  winner: number;
  deltaA: number;
  deltaB: number;
  height: number;
  viaRealm: boolean;
  /** what each side had earned going in */
  statsA?: { stamina: number; recovery: number; power: number };
  statsB?: { stamina: number; recovery: number; power: number };
}

export interface Stats {
  gnomes: number;
  alive: number;
  generations: number;
  clashes: number;
  breedFee: number;
  breedCooldown: number;
  clashCooldown: number;
  admin: string;
}

const b64 = (s: string) => btoa(unescape(encodeURIComponent(s)));
const unb64 = (s: string) => decodeURIComponent(escape(atob(s)));

async function rpc(method: string, params: Record<string, unknown>) {
  const res = await fetch(CONFIG.rpc, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: Date.now(), method, params }),
  });
  if (!res.ok) throw new Error(`RPC answered ${res.status}`);
  const body = await res.json();
  if (body.error) throw new Error(body.error.message || "RPC error");
  return body.result;
}

/** Evaluates a read-only expression on the arena and returns the string it gives back. */
export async function qeval(expr: string): Promise<string> {
  const result = await rpc("abci_query", { path: "vm/qeval", data: b64(`${CONFIG.arena}.${expr}`) });
  const base = result?.response?.ResponseBase;
  if (base?.Error) throw new Error(base.Log || "query failed");
  const raw = unb64(base?.Data || "");
  // qeval prints Go values like ("..." string). Pull the quoted string out.
  const m = raw.match(/^\("([\s\S]*)" string\)/);
  if (!m) return raw;
  return JSON.parse(`"${m[1]}"`);
}

export async function latestHeight(): Promise<number> {
  const r = await rpc("status", {});
  return Number(r?.sync_info?.latest_block_height || 0);
}

export async function loadGnomes(): Promise<GnomeView[]> {
  const out: GnomeView[] = [];
  for (let from = 0; ; from += 50) {
    const page: GnomeView[] = JSON.parse(await qeval(`GnomesJSON(${from}, 50)`));
    out.push(...page);
    if (page.length < 50) break;
  }
  return out;
}

export interface DomeSnapshot { source: "rpc" | "gnoweb" | "snapshot"; readAt?: string; at: number; stats: Stats; gnomes: GnomeView[]; clashes: ClashView[] }

/**
 * The whole dome in one read. On the deployed site this goes through
 * /api/dome, which reads the chain through the RPC or, when the public RPC is
 * down, through gnoweb. In local dev (no /api) it talks to the RPC directly.
 */
export async function loadDome(): Promise<DomeSnapshot> {
  try {
    const res = await fetch("/api/dome", { cache: "no-store" });
    if (res.ok && (res.headers.get("content-type") || "").includes("json")) return await res.json();
    if (res.status === 503) throw new Error("Gno.land is not answering right now");
  } catch (e) {
    if (String(e).includes("not answering")) throw e;
  }
  const [gnomes, clashes, stats] = await Promise.all([loadGnomes(), loadClashes(40), loadStats()]);
  return { source: "rpc", at: Date.now(), stats, gnomes, clashes };
}

export const loadClashes = async (n = 40): Promise<ClashView[]> => JSON.parse(await qeval(`ClashesJSON(${n})`));
export const loadStats = async (): Promise<Stats> => JSON.parse(await qeval(`StatsJSON()`));

// ---------------------------------------------------------------- Adena

declare global {
  interface Window {
    adena?: any;
  }
}

export function hasAdena() {
  return typeof window !== "undefined" && !!window.adena;
}

export const isPhone = () => /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);

const withTimeout = <T,>(p: Promise<T>, ms: number, msg: string) =>
  Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new Error(msg)), ms))]);

export async function connect(): Promise<string> {
  if (!window.adena) {
    throw new Error(isPhone() ? "PHONE" : "Install the Adena extension from adena.app, then reload this page.");
  }
  await withTimeout(window.adena.AddEstablish("CA.dome"), 60_000, "Adena didn't answer. Open the extension, unlock it, and try again.");
  const acc = await withTimeout<any>(window.adena.GetAccount(), 20_000, "Adena didn't answer. Open the extension, unlock it, and try again.");
  if (acc.status !== "success") throw new Error(acc.message || "Could not read your Adena account");
  try {
    if (acc.data.chainId && acc.data.chainId !== CONFIG.chainId) {
      await window.adena.SwitchNetwork(CONFIG.chainId);
    }
  } catch {
    /* the wallet will reject the tx with a clear message if the network is wrong */
  }
  return acc.data.address as string;
}

async function doContract(messages: unknown[], gasWanted = 30_000_000) {
  const res = await window.adena.DoContract({ messages, gasFee: 300_000, gasWanted });
  if (res.status !== "success") throw new Error(res.message || "The transaction failed");
  return res;
}

export async function call(caller: string, func: string, args: (string | number)[], sendUgnot = 0) {
  return doContract([
    {
      type: "/vm.m_call",
      value: {
        caller,
        send: sendUgnot ? `${sendUgnot}ugnot` : "",
        max_deposit: "",
        pkg_path: CONFIG.arena,
        func,
        args: args.map(String),
      },
    },
  ]);
}

export async function addPackage(creator: string, path: string, files: { name: string; body: string }[]) {
  const name = path.split("/").pop()!;
  return doContract(
    [{ type: "/vm.m_addpkg", value: { creator, send: "", max_deposit: "", package: { name, path, files } } }],
    50_000_000,
  );
}

export function gnowebLink(path: string) {
  return `${CONFIG.gnoweb}/${path.replace(/^gno\.land\//, "")}`;
}
