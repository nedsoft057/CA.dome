// PKGPATH: gno.land/r/test/not_admin
package not_admin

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
	testing.SetOriginCaller(bob)
	testing.SetRealm(testing.NewUserRealm(bob))
	arena.Found(cross(cur), "nope", "")
}

// Error:
// only the admin can found gnomes
