package combat

import (
	"strconv"
	"testing"

	"gno.land/p/gnodome/genes"
)

func same(x, y genes.Result) bool {
	if x.Winner != y.Winner || x.WinsA != y.WinsA || x.WinsB != y.WinsB || len(x.Rounds) != len(y.Rounds) {
		return false
	}
	for i := range x.Rounds {
		if x.Rounds[i] != y.Rounds[i] {
			return false
		}
	}
	return true
}

func TestFreshEqualsGenes(t *testing.T) {
	for i := 0; i < 60; i++ {
		a, b := genes.Random("a"+strconv.Itoa(i)), genes.Random("b"+strconv.Itoa(i))
		seed := strconv.Itoa(i)
		if !same(Clash(a, b, Stats{}, Stats{}, seed), genes.Clash(a, b, seed)) {
			t.Fatalf("fresh gnomes must fight exactly like p/genes (case %d)", i)
		}
	}
}

func TestStatsFor(t *testing.T) {
	s := StatsFor(9, 4)
	if s.Stamina != 18 || s.Recovery != 3 || s.Power != 4 {
		t.Fatalf("got %+v", s)
	}
	s = StatsFor(100, 100)
	if s.Stamina != MaxStamina || s.Recovery != MaxRecovery || s.Power != MaxPower {
		t.Fatalf("caps: %+v", s)
	}
}

func TestTrainingHelps(t *testing.T) {
	// the same matchups, once fresh and once with one side trained
	fresh, trained := 0, 0
	for i := 0; i < 200; i++ {
		a, b := genes.Random("x"+strconv.Itoa(i)), genes.Random("y"+strconv.Itoa(i))
		seed := strconv.Itoa(i)
		if Clash(a, b, Stats{}, Stats{}, seed).Winner == 1 {
			fresh++
		}
		if Clash(a, b, StatsFor(15, 6), Stats{}, seed).Winner == 1 {
			trained++
		}
	}
	if trained <= fresh+20 {
		t.Fatalf("training should matter: fresh %d, trained %d of 200", fresh, trained)
	}
}

func TestVectors(t *testing.T) {
	for i := 0; i < 6; i++ {
		a, b := genes.Random("va"+strconv.Itoa(i)), genes.Random("vb"+strconv.Itoa(i))
		sa, sb := StatsFor(i*3, i), StatsFor(i, i/2)
		r := Clash(a, b, sa, sb, "seed"+strconv.Itoa(i))
		line := "VEC " + a.Hex() + " " + b.Hex() + " " + strconv.Itoa(i*3) + "," + strconv.Itoa(i) + " " + strconv.Itoa(i) + "," + strconv.Itoa(i/2) + " seed" + strconv.Itoa(i) + " " + strconv.Itoa(r.Winner)
		for _, rd := range r.Rounds {
			line += " " + strconv.Itoa(rd.BidA) + "/" + strconv.Itoa(rd.BidB) + "/" + strconv.Itoa(rd.EnergyA) + "/" + strconv.Itoa(rd.EnergyB) + "/" + strconv.Itoa(rd.Winner)
		}
		t.Log(line)
	}
}
