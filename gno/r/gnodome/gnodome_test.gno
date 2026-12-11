package gnodome

import "testing"

func TestNames(t *testing.T) {
	if cleanName("  Spider<script>Queen!!  ") != "SpiderscriptQueen" {
		t.Fatalf("got %q", cleanName("  Spider<script>Queen!!  "))
	}
	if len(cleanName("abcdefghijklmnopqrstuvwxyz")) != MaxNameLen {
		t.Fatal("name not capped")
	}
}

func TestSwing(t *testing.T) {
	w, l := swing(1000, 1000)
	if w != 16 || l != -16 {
		t.Fatal("even match should swing 16")
	}
	up, _ := swing(900, 1300)
	down, _ := swing(1300, 900)
	if up != 32 || down != 4 {
		t.Fatalf("upset %d, expected %d", up, down)
	}
}
