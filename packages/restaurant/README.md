# @rm/restaurant

Pure domain logic for the restaurant vertical: money, bill totals, splitting,
buffet rules, kitchen routing, offline order queue.

**Rules for this package**

- No framework, database or network imports. Input in, output out.
- Money is integer satang (`Satang`), never floating baht.
- Anything a heavy endpoint needs lives here, so the endpoint can move to
  `route.go` / a Go service later by porting these functions 1:1 (tests are the spec).
