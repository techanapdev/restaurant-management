package loyverse

import (
	"testing"

	"github.com/techanapdev/restaurant-management/tools/migrator/internal/source"
)

// Odd cells must give an issue or a part, never a panic.
func FuzzParse(f *testing.F) {
	f.Add("items", "item-1", "Name", "45", "Y", "1")
	f.Add("lines", "1-0001", "SKU", "0.5", "N", "฿1,200")
	f.Add("receipts", "1-0002", "", "2026-10-01 12:00:00", "Refund", "(10)")
	f.Add("customers", "CUS1", "081-234-5678", "-5", "", "๑๐")
	f.Fuzz(func(t *testing.T, kind, a, b, c, d, e string) {
		row := source.RawRow{File: "f.csv", Kind: kind, Row: 2, Cells: map[string]string{
			"Handle": a, "Receipt number": a, "Customer code": a,
			"Name": b, "SKU": b, "Phone": b,
			"Default price": c, "Quantity": c, "Date": c, "Points balance": c,
			"Available for sale [S]": d, `Modifier - "M"`: d, "Receipt type": d,
			"Price [S]": e, "Gross sales": e, "Total collected": e,
		}}
		_, _ = Adapter{}.Parse(row)
	})
}
