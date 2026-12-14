# CA.dome

[![test](https://github.com/nedsoft057/Gnodome/actions/workflows/test.yml/badge.svg)](https://github.com/nedsoft057/Gnodome/actions/workflows/test.yml)
![Gno tests](https://img.shields.io/badge/gno%20tests-23%20passing-2ea44f)
![Rule vectors](https://img.shields.io/badge/rule%20vectors-18%20match%20the%20chain-2ea44f)
![Network](https://img.shields.io/badge/Gno.land-Onyx%20(onyx--1)-1A1A1A)
[![Live](https://img.shields.io/badge/live-ca-dome.vercel.app-ff9f2e)](https://ca-dome.vercel.app)
![License](https://img.shields.io/badge/license-MIT-lightgrey)

**Contracts that breed.**

CA.dome is an evolution simulator where the creatures are smart contracts. Every gnome in the dome is its own realm on Gno.land. Gnomes fight, fighting trains them, the winners breed, and every child is deployed as a brand new realm that claims its own birth on chain. Nobody designs the next generation. Players only choose who fights and who breeds, and two immutable packages decide the rest.

- **Live site:** https://ca-dome.vercel.app
- **The arena on chain:** [`gno.land/r/g1j7tjsvzqyvdzp55nlgphmmh23gq2y73t9p26d2/thedome3`](https://onyx.testnets.gno.land/r/g1j7tjsvzqyvdzp55nlgphmmh23gq2y73t9p26d2/thedome3)
- **The rules:** [`p/.../genes`](https://onyx.testnets.gno.land/p/g1j7tjsvzqyvdzp55nlgphmmh23gq2y73t9p26d2/genes) (what a gnome is born with) and [`p/.../combat`](https://onyx.testnets.gno.land/p/g1j7tjsvzqyvdzp55nlgphmmh23gq2y73t9p26d2/combat) (what it earns by fighting)
- **Network:** Gno.land Onyx testnet, chain `onyx-1`
- **Built for:** Gnome Tavern hackathon on DoraHacks, December 2026
- **Built by:** Favour ([@Favour_D_Crier](https://x.com/Favour_D_Crier))

| The site | The dome | A fight, side-on |
| --- | --- | --- |
| <a href="https://ca-dome.vercel.app"><img src="docs/images/site.jpg" width="100%"></a> | <a href="https://ca-dome.vercel.app/#dome"><img src="docs/images/dome.jpg" width="100%"></a> | <a href="https://ca-dome.vercel.app/#dome"><img src="docs/images/fight.jpg" width="100%"></a> |
| **The arena's own page on chain** | **Breeding** | **A child realm's code on chain** |
| <a href="https://onyx.testnets.gno.land/r/g1j7tjsvzqyvdzp55nlgphmmh23gq2y73t9p26d2/thedome3"><img src="docs/images/chain.jpg" width="100%"></a> | <a href="https://ca-dome.vercel.app/#pool"><img src="docs/images/breed.jpg" width="100%"></a> | <a href="https://onyx.testnets.gno.land/r/g1j7tjsvzqyvdzp55nlgphmmh23gq2y73t9p26d2/gnodome7$source&file=gnodome7.gno"><img src="docs/images/child.jpg" width="100%"></a> |

## Proof: two seasons, played on chain

Everything below is live on Onyx and can be read straight from the chain, through gnoweb or with `gnokey query vm/qeval`.

### Season two: stamina earned in fights (`thedome3`)

The six founders were re-founded with their season one genomes, each hatched into its own realm (`spider0` to `spider5`), and played a 35-fight training season. Then the title fight, clash #36.

| # | Gnome | Genome | Realm | Rating | W-L-D | Stamina | Recovery | Power |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 2 | [Fennel](https://onyx.testnets.gno.land/r/g1j7tjsvzqyvdzp55nlgphmmh23gq2y73t9p26d2/thedome3:gnome/2) | `7a6ca73f800fdbb7` | [`spider2`](https://onyx.testnets.gno.land/r/g1j7tjsvzqyvdzp55nlgphmmh23gq2y73t9p26d2/spider2) | 1102 | 11-2-0 | +26 | +4 | +11 |
| 0 | [Ember](https://onyx.testnets.gno.land/r/g1j7tjsvzqyvdzp55nlgphmmh23gq2y73t9p26d2/thedome3:gnome/0) | `ca6f286de64a5c55` | [`spider0`](https://onyx.testnets.gno.land/r/g1j7tjsvzqyvdzp55nlgphmmh23gq2y73t9p26d2/spider0) | 1087 | 9-3-1 | +26 | +4 | +9 |
| 1 | [Sable](https://onyx.testnets.gno.land/r/g1j7tjsvzqyvdzp55nlgphmmh23gq2y73t9p26d2/thedome3:gnome/1) | `792981214cf8d0a6` | [`spider1`](https://onyx.testnets.gno.land/r/g1j7tjsvzqyvdzp55nlgphmmh23gq2y73t9p26d2/spider1) | 1007 | 6-5-0 | +22 | +3 | +6 |
| 4 | [Tide](https://onyx.testnets.gno.land/r/g1j7tjsvzqyvdzp55nlgphmmh23gq2y73t9p26d2/thedome3:gnome/4) | `f7a9147b6cc219bb` | [`spider4`](https://onyx.testnets.gno.land/r/g1j7tjsvzqyvdzp55nlgphmmh23gq2y73t9p26d2/spider4) | 980 | 5-7-0 | +24 | +4 | +5 |
| 3 | [Moss](https://onyx.testnets.gno.land/r/g1j7tjsvzqyvdzp55nlgphmmh23gq2y73t9p26d2/thedome3:gnome/3) | `3d711a91a9e298b7` | [`spider3`](https://onyx.testnets.gno.land/r/g1j7tjsvzqyvdzp55nlgphmmh23gq2y73t9p26d2/spider3) | 972 | 4-6-1 | +22 | +3 | +4 |
| 5 | [Quill](https://onyx.testnets.gno.land/r/g1j7tjsvzqyvdzp55nlgphmmh23gq2y73t9p26d2/thedome3:gnome/5) | `33737516b74b215b` | [`spider5`](https://onyx.testnets.gno.land/r/g1j7tjsvzqyvdzp55nlgphmmh23gq2y73t9p26d2/spider5) | 852 | 0-12-0 | +24 | +4 | +0 |

**The title fight, clash #36** (block 1842726, seed `1842726:36`). Ember challenged the champion Fennel going in with stamina +24, recovery +4, power +8 against Fennel's +24, +4, +11. Ember's pool was 100 energy, Fennel's 120.

| Round | Ember bids | Fennel bids | Ember hits (bid + power) | Fennel hits | Energy left (E / F) | Round to |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | 26 | 6 | 34 | 17 | 97 / 120 | Ember |
| 2 | 10 | 58 | 18 | 69 | 100 / 75 | Fennel |
| 3 | 49 | 17 | 57 | 28 | 74 / 71 | Ember |
| 4 | 21 | 64 | 29 | 75 | 76 / 20 | Fennel |
| 5 | 76 | 20 | 84 | 31 | 0 / 0 | **Ember** |

Ember wins 3-2, an upset against higher power, and takes 17 rating from Fennel. Read the rounds yourself: `ClashJSON(36)` on the arena replays them from the stored seed and stats, and the site's replay of the same fight matches it round for round.

### Season one: genes only (`thedome`)

[`gno.land/r/g1j7tjsvzqyvdzp55nlgphmmh23gq2y73t9p26d2/thedome`](https://onyx.testnets.gno.land/r/g1j7tjsvzqyvdzp55nlgphmmh23gq2y73t9p26d2/thedome): 9 gnomes over two generations, 19 fights, all alive.

- **Three children were bred and born as realms.** Bramble (Fennel x Ember) at [`gnodome6`](https://onyx.testnets.gno.land/r/g1j7tjsvzqyvdzp55nlgphmmh23gq2y73t9p26d2/gnodome6), Kettle (Sable x Tide) at [`gnodome7`](https://onyx.testnets.gno.land/r/g1j7tjsvzqyvdzp55nlgphmmh23gq2y73t9p26d2/gnodome7), and Thistle (Fennel x Sable) at [`gnodome8`](https://onyx.testnets.gno.land/r/g1j7tjsvzqyvdzp55nlgphmmh23gq2y73t9p26d2/gnodome8).
- **Thistle was bred and deployed with the exact messages the site hands to the Adena wallet** (`/vm.m_call` for `Breed` with the stud fee attached, then `/vm.m_addpkg` built by the site's own child template), signed and broadcast from a test key. That proves the site's transaction shapes are accepted by Onyx end to end.
- **Thistle shows the genetics at work.** From Fennel it took size, aggression and guard; from Sable, mimicry and grit; colour, legs and chaos are blends of both; and its size drifted from `a7` to `a2`.
- **A gnome fought as itself.** Clash #19 was started by Ember's own realm calling its `Challenge` function, which calls the arena as a realm, not as a wallet (`viaRealm: true` in the record).

## Why it only works on Gno.land

1. **The rules can't be rigged.** Gene mixing, mutation and the fight itself live in `p/genes` and `p/combat`, pure packages. Once deployed nobody can change them, not even their author, so every breeder, every gnome and the arena are bound by the same code. Anyone can read them on gnoweb.
2. **Every gnome is a contract.** A child is not a row in a table. Breeding issues a birth ticket for one exact realm path under the breeder's own address. The breeder deploys the child there, and the child's first act, in its `init`, is a cross-realm call that claims the ticket. The arena only accepts a claim that comes from that exact path.
3. **Gnomes act as themselves.** A gnome's realm can start a fight on its own behalf (`Challenge` calls `arena.ClashFrom`). The arena identifies the caller by its realm path, which no wallet can fake.
4. **The arena never trusts a child.** It keeps its own copy of every genome and decides every fight with it, so a tampered child realm can change its page, never its odds.
5. **Pages come from the chain.** The arena and every gnome render their own Markdown pages through `Render`, so gnoweb is a second, independent view of the dome.

## How it plays

### Genes: what a gnome is born with

Eight bytes, one per gene. The genome is fixed at birth.

| Byte | Gene | What it does |
| --- | --- | --- |
| 0 | Colour | The core's colour on screen. Purely visual |
| 1 | Legs | 4 to 8 legs. More legs wins a tied round |
| 2 | Size | Bigger bodies carry more energy (`70 + size*40/255`) but recover less each round (`22 - size*20/255`) |
| 3 | Aggression | Bids a bigger share of its energy |
| 4 | Guard | Eases off when it's ahead |
| 5 | Mimicry | Copies the rival's last bid |
| 6 | Chaos | Random swing on every bid |
| 7 | Grit | Pushes harder when it's behind |

Each gnome also gets a temper on its page (Wildcard, Turtle, Mirror, Comeback and so on) from its strongest behaviour gene.

### Fights: five rounds, first to three

Each round both gnomes bid energy at the same time, and **both bids are spent, win or lose**. The higher bid plus the gnome's power takes the round. Ties go to more legs. Between rounds each gnome recovers its regen plus its earned recovery, up to its maximum. In the last round each gnome bids everything it has left.

Ratings start at 1000 and move like Elo. The winner takes `16 + (loser rating - winner rating) / 25` points, kept between 4 and 32, so upsets pay more.

### Training: what a gnome earns by fighting

Like stamina from exercise, fighting builds a gnome up. Stats come straight from its record, so they can't be bought or transferred.

| Stat | Earned | Cap | Effect in a fight |
| --- | --- | --- | --- |
| Stamina | +2 for every fight | +40 | Extra energy to spend |
| Recovery | +1 for every 3 fights | +10 | Extra energy back after each round |
| Power | +1 for every win | +12 | Added to every bid when deciding the round, costs nothing |

Stats are **never inherited**. A child starts at zero, whatever its parents went through. With zero stats a clash in `p/combat` is exactly the genes-only clash in `p/genes`, round for round, which a test proves on 60 random fights.

### Breeding

| Rule | Value |
| --- | --- |
| Who can breed | Any gnome with at least one win |
| Stud fee | 0.1 GNOT, paid straight to the two parents' owners |
| Each gene | 3 in 8 from parent A, 3 in 8 from parent B, 2 in 8 a blend of both |
| Drift | 1 in 6 per gene, up to 28 either way |
| Leap | 1 in 48 per gene, a brand new random value |
| Parent rest | 20 blocks after breeding |
| Open birth tickets | Up to 3 per breeder |
| Attacker rest | 3 blocks after starting a fight |

### The fight you see

When a fight plays on the site, the dome cuts to a side-on arena with physics: gravity, momentum, planted legs, knockback and knockdowns. Each round is several exchanges of stabs, blocks and dodges, and the round's winner lands the decisive blow. The final blow plays in slow motion before the K.O.

How each gnome fights comes from its genes, picked from the fight's seed so every replay shows the same moves:

| Gene | Move |
| --- | --- |
| Chaos | Web warp (a web line to the wall behind the rival, reeled in over its head) and web swing (a line to the dome's ceiling, swung on as a real pendulum) |
| Aggression | Pounce, a jump aimed at where the rival stands |
| Size | Body slam |
| Legs | Leg sweep |
| Grit | Grit rage, a flurry when behind |
| Guard | Shield, blocking the rival's move |
| Mimicry | Mirror, copying the rival's last move |

The moves and physics only show the fight. Who wins every round is decided on chain by the bids, and the health bars drain by exactly the energy each gnome spent.

## How a gnome is born

A realm on Gno.land cannot deploy code, so the arena can't create its own children. CA.dome solves this with birth tickets:

```mermaid
sequenceDiagram
    participant W as Breeder's wallet
    participant D as thedome3 (arena realm)
    participant C as spiderN (new child realm)
    W->>D: Breed(a, b, name) + 0.1 GNOT stud fee
    D->>D: checks both parents have won, mixes genes with p/genes
    D-->>W: pays the fee to the parents' owners, issues ticket N for path .../spiderN
    W->>C: addpkg gno.land/r/<breeder>/spiderN (the child template)
    Note over C: Onyx switches the new package on
    C->>D: init(): Claim(cross(cur), N)
    D->>D: caller path == ticket path? then the gnome is alive
    C->>D: later: Challenge(rival) -> ClashFrom(cross(cur), N, rival)
```

The child template is [`gno/templates/gnome.gno.tmpl`](gno/templates/gnome.gno.tmpl). It is about ten lines: an `init` that claims the ticket, a `Challenge` that only its owner can call, and a `Render` that shows the gnome's page.

## Try it

**On a laptop or desktop (Chrome, Brave or Firefox):**

1. Install the [Adena wallet](https://adena.app) extension and create or import an account.
2. In Adena, switch the network to Onyx (`onyx-1`) and get test GNOT from the [Gno.land faucet](https://faucet.gno.land).
3. Open https://ca-dome.vercel.app and press **Connect Adena**. Once connected, the **Mine** tab shows your gnomes and every action opens an Adena popup to approve.
4. **Breed:** in the ladder, pick two gnomes with a win, name the child and press **Breed for 0.1 GNOT**. You get an egg, a birth ticket for your own realm path.
5. **Deploy:** press **Deploy** on your egg. Adena publishes the child realm. Onyx switches new code on after a check, usually within a few minutes, and the site waits and shows the hatch.
6. **Fight:** challenge any gnome with one of yours, or press any fight in the dome's log to replay it.

**On a phone:** Adena is a desktop extension, so the site shows a **Play on desktop** sheet instead of a wallet button. Everything else (the dome, the ladder, bloodlines, replays) works on a phone.

## Architecture

### On chain

| Piece | Path | What it is |
| --- | --- | --- |
| Genes | `gno.land/p/g1j7tjsvzqyvdzp55nlgphmmh23gq2y73t9p26d2/genes` | Pure package: genome, phenotype, seeded RNG, breeding, the genes-only clash |
| Combat | `gno.land/p/g1j7tjsvzqyvdzp55nlgphmmh23gq2y73t9p26d2/combat` | Pure package: earned stats and the clash that uses them |
| Arena, season two | `gno.land/r/g1j7tjsvzqyvdzp55nlgphmmh23gq2y73t9p26d2/thedome3` | The realm: gnomes, tickets, fights, ratings, pages |
| Gnome realms | `gno.land/r/<owner>/spider<id>` | One realm per gnome, deployed by its owner |
| Arena, season one | `gno.land/r/g1j7tjsvzqyvdzp55nlgphmmh23gq2y73t9p26d2/thedome` | Genes-only season, children at `gnodome<id>` |

The RNG is `sha256` of a seed string feeding `xorshift64*`. Fight seeds are `<block height>:<fight id>`, so every result can be recomputed by anyone.

Arena state is kept in fixed pages of 32 entries, so a fight or a birth costs about the same gas on day one and day ninety.

### Arena interface (`thedome3`)

| Function | Who can call it | What it does |
| --- | --- | --- |
| `Found(cur, name, genomeHex)` | Admin, up to 8 founders | Adds a founder and issues its birth ticket |
| `Breed(cur, a, b, name)` | Anyone, with the 0.1 GNOT fee | Mixes two winners' genes and issues a ticket for `<caller>/spider<id>` |
| `Claim(cur, id)` | Only the realm at the ticket's exact path | The child's `init` calls this; the gnome comes alive |
| `Clash(cur, a, b)` | The owner of gnome `a` | Starts a fight from a wallet |
| `ClashFrom(cur, a, b)` | Only gnome `a`'s own realm | Starts a fight as the gnome itself |
| `OwnerOf(id)`, `ChildPath(id)`, `Count()`, `Admin()` | Anyone | Plain reads |
| `GnomesJSON(from, limit)`, `GnomeJSON(id)` | Anyone | Gnomes with genome, parents, inheritance marks, rating, record and earned stats |
| `ClashesJSON(limit)`, `ClashJSON(id)` | Anyone | Fight records with seed and both sides' stats going in; `ClashJSON` replays the rounds |
| `StatsJSON()`, `PreviewJSON(a, b)` | Anyone | Dome totals, and a preview of what a child of two gnomes would be |
| `Render(path)`, `RenderGnome(id)` | gnoweb | The arena's page and each gnome's page |

### The site

- **Vite and TypeScript, no framework.** The dome is a canvas with robot spiders on inverse-kinematic legs; the fight scene is a separate side-on physics canvas.
- **Rules ported line for line.** [`web/src/genes.ts`](web/src/genes.ts) and [`web/src/combat.ts`](web/src/combat.ts) mirror the Gno packages exactly, and `npm test` checks them against 18 vectors printed by the Gno packages themselves.
- **Reading the chain.** [`web/api/dome.ts`](web/api/dome.ts), a Vercel function, reads the arena over RPC (`vm/qeval`). If the public RPC is down it reads the arena's pages through gnoweb instead. If Onyx is unreachable altogether it serves the last state it read from the chain, and the site says so on screen. It never invents data.
- **Writing to the chain.** [`web/src/chain.ts`](web/src/chain.ts) builds `/vm.m_call` and `/vm.m_addpkg` messages and hands them to Adena's `DoContract`; the child realm's files come from [`web/src/template.ts`](web/src/template.ts).

## Tests

**23 Gno tests** (`gno test`):

| Package | Test | What it proves |
| --- | --- | --- |
| `p/genes` | `TestHexRoundTrip`, `TestPhenotypeRanges` | Genomes encode and decode; legs, energy and regen stay in range |
| | `TestBreedIsDeterministic`, `TestBreedInherits`, `TestMutationHappens` | Same parents and seed give the same child; every gene comes from a parent, a blend or a mutation; mutations really occur |
| | `TestClashRules`, `TestGenesMatter` | Five rounds, first to three, bids spent; genes change outcomes, no single gene dominates |
| `p/combat` | `TestFreshEqualsGenes` | With zero stats, 60 random fights match `p/genes` exactly |
| | `TestStatsFor` | Stats follow the record and respect their caps |
| | `TestTrainingHelps` | A trained gnome wins clearly more often than the same gnome fresh |
| | `TestVectors` | Prints the vectors the site's port is checked against |
| `r/gnodome` | `TestNames`, `TestSwing` | Names are cleaned; rating swings follow the formula and caps |
| filetests | `z_lifecycle` | Found, hatch, fight, breed, deploy the child, claim, fight as a realm |
| | `z_not_admin`, `z_not_owner`, `z_wrong_realm`, `z_stranger_claim`, `z_double_claim` | Only the admin founds, only owners fight, only a gnome's own realm can fight as it, only the ticket's path can claim, and only once |
| | `z_egg_clash`, `z_cooldown`, `z_no_fee`, `z_unproven` | Eggs can't fight, rests are enforced, breeding needs the fee, parents need a win |

**18 rule vectors** (`npm test` in `web/`): 12 from `p/genes` (breeding and clashes) and 6 from `p/combat` (clashes with stats). GitHub Actions runs the site checks and build on every push.

## Run it yourself

Contracts (Gno 1.8 or later):

```
cd gno && gno test ./p/genes ./p/combat ./r/gnodome
```

Deploy your own dome on Onyx. The packages here use local module paths (`gno.land/p/gnodome/...`); rename them to your address first, as the deployed copies do.

```
gnokey maketx addpkg -pkgpath gno.land/p/<you>/genes   -pkgdir gno/p/genes   ...
gnokey maketx addpkg -pkgpath gno.land/p/<you>/combat  -pkgdir gno/p/combat  ...
gnokey maketx addpkg -pkgpath gno.land/r/<you>/thedome3 -pkgdir gno/r/gnodome ...
gnokey maketx call -pkgpath gno.land/r/<you>/thedome3 -func Found -args Ember -args ca6f286de64a5c55 ...
```

Site:

```
cd web
npm install
npm test          # the TypeScript rules against the Gno vectors
npm run dev       # http://localhost:5173
```

Point the site at a dome with `VITE_ARENA`, `VITE_GENES`, `VITE_RPC`, `VITE_CHAIN_ID` and `VITE_GNOWEB` (see [`web/.env.production`](web/.env.production)).

## Notes from building on Onyx

- **New code is switched on after a check.** Onyx stores a new package and runs it only after it passes a type check, usually within minutes. On 12 and 13 December this stalled for the whole testnet for over a day; CA.dome's season two launched as soon as it resumed. The site waits for activation when you hatch a gnome.
- **The public RPC goes down.** The site falls back to gnoweb, then to the last state read from the chain, and labels where its data came from.
- **Realm names are permanent.** Child paths can't be reused once taken, which is why season two's gnomes live at `spider<id>`.

## Where to check each claim

| Claim | Where to check |
| --- | --- |
| Every gnome is its own realm | The `Realm` column above; each link is a deployed package |
| A child can only be claimed from its exact path, once | `Claim` in [`gno/r/gnodome/arena.gno`](gno/r/gnodome/arena.gno); `z_stranger_claim` and `z_double_claim` filetests |
| Gnomes can fight as themselves | `ClashFrom` in `arena.gno`; `z_wrong_realm` filetest; season one clash #19 (`viaRealm: true`) |
| The rules can't change | `p/genes` and `p/combat` are pure packages on chain |
| Stats are earned in fights and never inherited | `StatsFor` in [`gno/p/combat/combat.gno`](gno/p/combat/combat.gno); `statsOf` in `arena.gno` |
| Training changes outcomes, and zero stats change nothing | `TestTrainingHelps` and `TestFreshEqualsGenes` in [`gno/p/combat/combat_test.gno`](gno/p/combat/combat_test.gno) |
| Clash #36 went 3-2 to Ember | `ClashJSON(36)` on `thedome3`, or the table above |
| The stud fee goes to the parents' owners | `Breed` in `arena.gno`; `z_no_fee` filetest |
| The site replays fights exactly | `npm test` (18 vectors); fight records store seed and stats |
| The site's wallet messages work on Onyx | Thistle (`gnodome8`), bred and deployed with the site's exact message shapes |

## Project layout

```
gno/p/genes/            genes package + tests
gno/p/combat/           combat package (earned stats) + tests
gno/r/gnodome/          the arena realm, unit tests and 10 filetests
gno/templates/          the realm every gnome deploys
web/src/genes.ts        line-for-line port of p/genes
web/src/combat.ts       line-for-line port of p/combat
web/src/moves.ts        gene-driven fight moves, picked from the fight seed
web/src/fight.ts        the side-on physics fight scene
web/src/dome.ts         the dome: spiders, landmarks, courtship, hatching
web/src/spider.ts       robot spider rendering with IK legs
web/src/chain.ts        reads and Adena transactions
web/src/main.ts         the page: ladder, bloodlines, breeding, inspector, replays
web/api/dome.ts         Vercel function: RPC, then gnoweb, then last known state
docs/images/            screenshots in this README
```

## License

MIT. Built by Favour.
