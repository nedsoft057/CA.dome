package genes

import "testing"

func TestHexRoundTrip(t *testing.T) {
	g := Genome{0, 1, 2, 3, 250, 251, 254, 255}
	h := g.Hex()
	if h != "00010203fafbfeff" {
		t.Fatalf("hex = %s", h)
	}
	back, err := ParseHex(h)
	if err != nil || back != g {
		t.Fatalf("round trip failed: %v %v", back, err)
	}
	if _, err := ParseHex("zz"); err == nil {
		t.Fatal("expected error for short hex")
	}
	if _, err := ParseHex("zz010203fafbfeff"); err == nil {
		t.Fatal("expected error for bad hex")
	}
}

func TestPhenotypeRanges(t *testing.T) {
	lo := Genome{}
	hi := Genome{255, 255, 255, 255, 255, 255, 255, 255}
	if lo.Legs() != 4 || hi.Legs() != 8 {
		t.Fatalf("legs %d..%d", lo.Legs(), hi.Legs())
	}
	if lo.Energy() != 70 || hi.Energy() != 110 || lo.Regen() != 22 || hi.Regen() != 2 {
		t.Fatalf("energy %d..%d", lo.Energy(), hi.Energy())
	}
	if hi.Hue() >= 360 {
		t.Fatalf("hue %d", hi.Hue())
	}
	g := Genome{0, 0, 0, 10, 20, 200, 30, 40}
	if g.Temper() != "Mirror" {
		t.Fatalf("temper %s", g.Temper())
	}
}

func TestBreedIsDeterministic(t *testing.T) {
	a := Random("a")
	b := Random("b")
	x := Breed(a, b, "42")
	y := Breed(a, b, "42")
	if x.Child != y.Child {
		t.Fatal("same seed must give same child")
	}
	z := Breed(a, b, "43")
	if x.Child == z.Child {
		t.Fatal("different seeds should usually give different children")
	}
}

func TestBreedInherits(t *testing.T) {
	a := Random("mum")
	b := Random("dad")
	for s := 0; s < 50; s++ {
		birth := Breed(a, b, string(rune('a'+s%26))+string(rune('0'+s/26)))
		for i := 0; i < NumGenes; i++ {
			if birth.Mutated[i] {
				continue
			}
			c := birth.Child[i]
			switch {
			case birth.FromA[i]:
				if c != a[i] {
					t.Fatalf("gene %d should come from A", i)
				}
			case birth.Blended[i]:
				if c != uint8((int(a[i])+int(b[i])+1)/2) {
					t.Fatalf("gene %d should be a blend", i)
				}
			default:
				if c != b[i] {
					t.Fatalf("gene %d should come from B", i)
				}
			}
		}
	}
}

func TestMutationHappens(t *testing.T) {
	a := Random("x")
	b := Random("y")
	mutated := 0
	for s := 0; s < 40; s++ {
		birth := Breed(a, b, "seed"+string(rune('A'+s)))
		for _, m := range birth.Mutated {
			if m {
				mutated++
			}
		}
	}
	// 320 genes at roughly 1 in 6: expect plenty, but not all.
	if mutated < 20 || mutated > 120 {
		t.Fatalf("unexpected mutation count %d", mutated)
	}
}

func TestClashRules(t *testing.T) {
	a := Random("red")
	b := Random("blue")
	res := Clash(a, b, "1")
	again := Clash(a, b, "1")
	if res.Winner != again.Winner || len(res.Rounds) != len(again.Rounds) {
		t.Fatal("clash must be deterministic")
	}
	if len(res.Rounds) < ToWin || len(res.Rounds) > Rounds {
		t.Fatalf("bad round count %d", len(res.Rounds))
	}
	ea, eb := a.Energy(), b.Energy()
	for i, rd := range res.Rounds {
		ea -= rd.BidA
		eb -= rd.BidB
		if ea < 0 || eb < 0 {
			t.Fatal("energy went negative")
		}
		if i < Rounds-1 {
			ea, eb = refill(ea, a), refill(eb, b)
		}
		if rd.EnergyA != ea || rd.EnergyB != eb {
			t.Fatal("energy bookkeeping is off")
		}
	}
}

func TestGenesMatter(t *testing.T) {
	// A big, gritty, aggressive gnome should beat a tiny timid one most of the time.
	brute := Genome{10, 255, 255, 200, 40, 0, 10, 220}
	mouse := Genome{10, 0, 0, 0, 255, 0, 0, 0}
	wins := 0
	for s := 0; s < 30; s++ {
		if Clash(brute, mouse, "s"+string(rune('a'+s))).Winner == 1 {
			wins++
		}
	}
	if wins < 20 {
		t.Fatalf("brute only won %d/30", wins)
	}
}
