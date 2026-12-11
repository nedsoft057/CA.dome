// PKGPATH: gno.land/r/test/stranger_claim
package stranger_claim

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
	testing.SetRealm(testing.NewCodeRealm("gno.land/r/" + bob.String() + "/gnodome0"))
	arena.Claim(cross(cur), a)
}

// Error:
// this realm is not gno.land/r/g1vfhhxu6lta047h6lta047h6lta047h6letcvqk/gnodome0
