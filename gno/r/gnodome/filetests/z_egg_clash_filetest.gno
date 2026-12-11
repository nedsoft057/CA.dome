// PKGPATH: gno.land/r/test/egg_clash
package egg_clash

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
	arena.Clash(cross(cur), a, b)
}

// Error:
// Ember has not hatched yet
