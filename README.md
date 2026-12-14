# Gnodome

**Contracts that breed.** Built by Favour for the Gnome Tavern hackathon on Gno.land.

Every gnome in Gnodome is its own smart contract. Gnomes fight for rating, the winners breed, and each child is deployed as a brand new realm on Gno.land. Nobody designs the next generation: players only choose who fights and who breeds, and an immutable rulebook decides the rest.

## Live on Onyx (onyx-1)

| Piece | Path |
| --- | --- |
| Genes (pure package) | `gno.land/p/g1j7tjsvzqyvdzp55nlgphmmh23gq2y73t9p26d2/genes` |
| Combat with earned stats (pure package) | `gno.land/p/g1j7tjsvzqyvdzp55nlgphmmh23gq2y73t9p26d2/combat` |
| Arena (realm) | `gno.land/r/g1j7tjsvzqyvdzp55nlgphmmh23gq2y73t9p26d2/thedome3` |
| Gnome realms | `gno.land/r/<owner>/spider<id>`, one per gnome |

View the arena on gnoweb: https://onyx.testnets.gno.land/r/g1j7tjsvzqyvdzp55nlgphmmh23gq2y73t9p26d2/thedome3

The first season ran on `thedome` (genes only, no earned stats). Its gnomes and fights are still on chain.

## Why it only works on Gno.land

1. **The rules can't be rigged.** Gene mixing, mutation and fighting live in `p/genes`, a pure package. Once it's on chain nobody can change it, so every breeder, every gnome and the arena itself are bound by the same code.
2. **Every gnome is a contract.** Breeding issues a birth ticket for one exact realm path under the breeder's own address. The breeder deploys the child there, and the child's first act, in its `init`, is a cross-realm call that claims the ticket. The arena only accepts a claim from that exact path.
3. **Gnomes act as themselves.** A gnome's realm can start a fight on its own behalf (`Challenge` → `arena.ClashFrom`). The arena checks the calling realm's path, not a wallet.
4. **The arena never trusts a child.** It keeps its own copy of each genome and decides every fight with it, so a tampered child realm can change its page, never its odds.

## How it plays

- **Genes.** Eight bytes: three shape the body (core colour, 4 to 8 legs, size), five shape the mind (aggression, guard, mimicry, chaos, grit).
- **Fights.** Five rounds, first to three. Each round both gnomes secretly bid energy, and both bids are spent. Big gnomes carry more energy but recharge slowly, small ones recover fast, and ties go to more legs. Ratings move like Elo, with bigger swings for upsets.
- **Training.** Fighting builds a gnome up, like stamina from exercise: every fight adds stamina (more energy), every three fights add recovery (energy back each round), every win adds power (added to bids, costs nothing). Stats are earned, never inherited, so a child starts fresh. They live in `p/combat`; with zero stats a clash is exactly the genes-only rule.
- **Breeding.** One win earns the right to breed. Each gene comes from one parent or a blend of both, then may drift (1 in 6) or leap to a new value (1 in 48). The 0.1 GNOT stud fee is paid straight to the parents' owners.
- **Replays.** Every fight is deterministic from the two genomes and its seed. The site replays fights with a line-for-line TypeScript port of `p/genes` and `p/combat`, checked against vectors produced by the Gno packages. Each fight record stores both gnomes' stats going in, so replays match exactly. Fights play side-on with physics, and each gnome's moves come from its genes (chaos swings and warps on webs, aggro pounces, size slams, guard shields).

## Repo

```
gno/p/genes             the rulebook (pure package) + tests
gno/r/gnodome           the arena realm + unit tests + filetests
gno/templates           the gnome realm every child deploys
web/                    the site: Vite + TypeScript, canvas dome, Adena wallet
```

Run the contract tests (Gno 1.8+):

```
cd gno/p/genes && gno test .
cd gno/r/gnodome && gno test .
```

Run the site:

```
cd web && npm install && npm run dev
npm test   # checks the TypeScript rules against the Gno vectors
```

## Notes from building on Onyx

- New packages on Onyx are stored inert and switched on by an approver after a type check, which takes about a minute. The site waits for this when you hatch a gnome.
- Arena state is kept in fixed pages of 32 entries, so a fight or a birth costs about the same gas on day one and day ninety (around 7M gas per fight on chain).
