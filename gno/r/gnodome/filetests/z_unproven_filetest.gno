// PKGPATH: gno.land/r/test/unproven
package unproven

import (
	"chain"
	"testing"

	"gno.land/p/nt/testutils/v0"
	arena "gno.land/r/gnodome/gnodome"
)

var (
	boss = testutils.TestAddress("boss")
	bob  = testutils.TestAddress("bob")
)

func main(cur realm) {
	testing.SetOriginCaller(boss)
	testing.SetRealm(testing.NewUserRealm(boss))
	testing.SetOriginSend(chain.Coins{})
	a := arena.Found(cross(cur), "Ember", "20f0f0e040201060")
	b := arena.Found(cross(cur), "Moss", "8080401090d02020")
	_, _ = a, b
	for _, id := range []int{a, b} {
		testing.SetRealm(testing.NewCodeRealm(arena.ChildPath(id)))
		arena.Claim(cross(cur), id)
	}
	testing.SetOriginCaller(boss)
	testing.SetRealm(testing.NewUserRealm(boss))
	testing.SetOriginCaller(bob)
	testing.SetRealm(testing.NewUserRealm(bob))
	testing.SetOriginSend(chain.Coins{{"ugnot", arena.BreedFee}})
	arena.Breed(cross(cur), a, b, "Kit")
}

// Error:
// Ember has not won a clash yet
