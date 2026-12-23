package loyverse

import (
	"testing"

	"github.com/techanapdev/restaurant-management/tools/migrator/internal/canon"
	"github.com/techanapdev/restaurant-management/tools/migrator/internal/mapping"
)

// With several workers the rows of a repeated receipt number arrive in any order;
// the first row of the file is kept and the others are reported.
func TestFirstReceiptRowWins(t *testing.T) {
	row := func(n int, total int64) receipt {
		return receipt{Ref: canon.Ref{File: "receipts.csv", Row: n}, No: "1-1001", Store: "S", Payment: "Cash", Total: total}
	}
	m := mapping.Empty()
	m.Branches = map[string]string{"S": "MAIN"}
	for _, order := range [][]receipt{
		{row(2, 100), row(5, 200), row(9, 300)},
		{row(9, 300), row(5, 200), row(2, 100)},
		{row(5, 200), row(2, 100), row(9, 300)},
	} {
		c := Adapter{}.NewCollector(m)
		for _, r := range order {
			c.Add(r)
		}
		ds, issues, _ := c.Finish()
		if len(ds.Sales) != 1 || ds.Sales[0].Total != 100 {
			t.Fatalf("kept %+v, want the row 2 receipt", ds.Sales)
		}
		rows := map[int]bool{}
		for _, is := range issues {
			rows[is.Row] = true
		}
		if !rows[5] || !rows[9] || rows[2] {
			t.Fatalf("reported rows %v, want 5 and 9", rows)
		}
	}
}
