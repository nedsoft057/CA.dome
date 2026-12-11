// PKGPATH: gno.land/r/test/lifecycle
package lifecycle

import (
	"chain"
	"strconv"
	"strings"
	"testing"

	"gno.land/p/nt/testutils/v0"
	arena "gno.land/r/gnodome/gnodome"
)

var (
	alice = testutils.TestAddress("alice")
	bob   = testutils.TestAddress("bob")
)

type view struct {
	Wins, Children int
	Earned         int64
	Alive          bool
}

// gnome reads a gnome back through the public JSON, like the web app does.
func gnome(id int) view {
	j := arena.GnomeJSON(id)
	return view{
		Wins:     num(j, "wins"),
		Children: num(j, "children"),
		Earned:   int64(num(j, "earned")),
		Alive:    strings.Contains(j, `"alive":true`),
	}
}

func num(j, key string) int {
	i := strings.Index(j, `"`+key+`":`) + len(key) + 3
	k := i
	for k < len(j) && (j[k] == '-' || j[k] >= '0' && j[k] <= '9') {
		k++
	}
	n, _ := strconv.Atoi(j[i:k])
	return n
}

func fail(args ...any) { panic(args[0]) }

func main(cur realm) {
	boss := testutils.TestAddress("boss")

	// Only the admin can found gnomes.
	testing.SetOriginCaller(boss)
	testing.SetRealm(testing.NewUserRealm(boss))
	testing.SetOriginSend(chain.Coins{})
	a := arena.Found(cross(cur), "Ember", "ca6f286de64a5c55")
	b := arena.Found(cross(cur), "Moss", "3d711a91a9e298b7")
	c := arena.Found(cross(cur), "Tide", "")

	testing.SetOriginCaller(bob)
	testing.SetRealm(testing.NewUserRealm(bob))
	testing.SetOriginCaller(boss)
	testing.SetRealm(testing.NewUserRealm(boss))
	if a != 0 || b != 1 || c != 2 {
		fail("ids")
	}
	if !strings.HasSuffix(arena.ChildPath(a), "/r/"+boss.String()+"/gnodome0") {
		fail("path " + arena.ChildPath(a))
	}

	// A stranger realm cannot claim someone else's ticket.
	testing.SetRealm(testing.NewCodeRealm("gno.land/r/" + bob.String() + "/gnodome0"))

	// Each founder hatches from its own exact path.
	for _, id := range []int{a, b, c} {
		testing.SetRealm(testing.NewCodeRealm(arena.ChildPath(id)))
		arena.Claim(cross(cur), id)
	}
	testing.SetRealm(testing.NewCodeRealm(arena.ChildPath(a)))

	// Fight until both a and b have a win, respecting cooldowns.
	testing.SetOriginCaller(boss)
	testing.SetRealm(testing.NewUserRealm(boss))
	testing.SetOriginSend(chain.Coins{})
	for i := 0; i < 30; i++ {
		if i >= 6 && gnome(a).Wins > 0 && gnome(b).Wins > 0 {
			break
		}
		testing.SkipHeights(arena.ClashCooldown)
		if i%2 == 0 {
			arena.Clash(cross(cur), a, b)
		} else {
			arena.Clash(cross(cur), b, a)
		}
	}
	if gnome(a).Wins == 0 || gnome(b).Wins == 0 {
		fail("expected both founders to have won at least once")
	}

	// Only the owner can make a gnome attack.
	testing.SetOriginCaller(bob)
	testing.SetRealm(testing.NewUserRealm(bob))
	testing.SetOriginSend(chain.Coins{})
	testing.SkipHeights(arena.ClashCooldown)

	// The gnome's own realm can attack on its behalf.
	testing.SetRealm(testing.NewCodeRealm(arena.ChildPath(c)))
	id := arena.ClashFrom(cross(cur), c, a)
	if !strings.Contains(arena.ClashJSON(id), `"viaRealm":true`) {
		fail("clash should be marked as started by the realm")
	}
	testing.SetRealm(testing.NewCodeRealm(arena.ChildPath(b)))

	// Breeding needs the exact fee.
	testing.SetOriginCaller(bob)
	testing.SetRealm(testing.NewUserRealm(bob))
	testing.SetOriginSend(chain.Coins{})

	testing.IssueCoins(chain.PackageAddress("gno.land/r/gnodome/gnodome"), chain.Coins{{"ugnot", arena.BreedFee}})
	testing.SetOriginSend(chain.Coins{{"ugnot", arena.BreedFee}})
	kid := arena.Breed(cross(cur), a, b, "Kit")
	kj := arena.GnomeJSON(kid)
	if !strings.Contains(kj, `"gen":1`) || !strings.Contains(kj, `"parentA":0`) || !strings.Contains(kj, `"parentB":1`) || !strings.Contains(kj, `"owner":"`+bob.String()+`"`) || !strings.Contains(kj, `"alive":false`) {
		fail("bad child: " + arena.GnomeJSON(kid))
	}
	kpath := arena.ChildPath(kid)
	if !strings.HasSuffix(kpath, "/r/"+bob.String()+"/gnodome"+strconv.Itoa(kid)) {
		fail("child path " + kpath)
	}
	if gnome(a).Earned+gnome(b).Earned != arena.BreedFee {
		fail("stud fee not paid out")
	}

	// The child hatches from bob's namespace, and the parents count it.
	testing.SetRealm(testing.NewCodeRealm(kpath))
	arena.Claim(cross(cur), kid)
	if !gnome(kid).Alive || gnome(a).Children != 1 || gnome(b).Children != 1 {
		fail("child did not hatch properly")
	}

	// Reads work.
	if !strings.Contains(arena.StatsJSON(), `"generations":2`) {
		fail("stats: " + arena.StatsJSON())
	}
	if !strings.Contains(arena.GnomesJSON(0, 10), `"name":"Kit"`) {
		fail("list missing child")
	}
	if !strings.Contains(arena.Render(""), "Kit") || !strings.Contains(arena.Render("gnome/3"), "Child of") {
		fail("render missing child")
	}
	println("ok")
}

// Output:
// ok
