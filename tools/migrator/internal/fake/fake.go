// Package fake writes made-up export files for testing the migrator: a shop on
// our template-v1 workbook and a shop on a Loyverse-style export, with Thai
// menus, members and months of sales, plus rows that are wrong on purpose.
//
// Everything is fictional and generated from a seed. Sales are generated per
// store and day from their own seed, so a run with more days produces the same
// earlier days plus new ones (a final "delta" export).
package fake

import (
	"encoding/csv"
	"fmt"
	"io"
	"math/rand/v2"
	"os"
	"path/filepath"
	"strconv"
	"time"

	"github.com/xuri/excelize/v2"
	"golang.org/x/text/encoding/charmap"

	"github.com/techanapdev/restaurant-management/tools/migrator/internal/source/template"
)

type Options struct {
	Seed        uint64
	Days        int // days of sales, starting at Start
	BillsPerDay int // per store, on an average weekday
	Members     int // template shop; the Loyverse shop gets 1.5×
}

// Start is the first day of generated sales.
var Start = time.Date(2026, 8, 23, 0, 0, 0, 0, time.FixedZone("Asia/Bangkok", 7*3600))

// Branch codes of the two simulated shops, as created by sim/setup.sql.
const (
	TemplateBranch1, TemplateBranch2 = "SIM-T1", "SIM-T2"
	LoyStore1, LoyStore2, LoyClosed  = "สาขาอารีย์", "สาขาสยาม", "สาขาเก่า (ปิดแล้ว)"
)

var (
	categories = []struct{ key, name string }{
		{"C01", "ข้าวราด"}, {"C02", "ก๋วยเตี๋ยว"}, {"C03", "กับข้าว"}, {"C04", "ของทอด"}, {"C05", "ของหวาน"}, {"C06", "เครื่องดื่ม"},
	}
	dishes = map[string][]string{
		"C01": {"ข้าวกะเพราหมูสับ", "ข้าวกะเพราไก่", "ข้าวผัดหมู", "ข้าวผัดกุ้ง", "ข้าวหมูกระเทียม", "ข้าวพริกแกงหมู", "ข้าวไข่เจียวหมูสับ", "ข้าวคะน้าหมูกรอบ", "ข้าวหน้าเป็ด", "ข้าวผัดพริกเผาทะเล"},
		"C02": {"ก๋วยเตี๋ยวต้มยำหมู", "ก๋วยเตี๋ยวเรือ", "เส้นใหญ่ราดหน้า", "ผัดซีอิ๊วหมู", "ผัดไทยกุ้งสด", "บะหมี่เกี๊ยวหมูแดง", "เย็นตาโฟ", "สุกี้น้ำ"},
		"C03": {"ต้มยำกุ้งน้ำข้น", "แกงเขียวหวานไก่", "ผัดผักบุ้งไฟแดง", "ไข่เจียวปู", "ต้มจืดเต้าหู้หมูสับ", "ปลากะพงนึ่งมะนาว", "ยำวุ้นเส้น", "ลาบหมู", "ส้มตำไทย", "แกงส้มชะอม"},
		"C04": {"หมูทอดกระเทียม", "ไก่ทอดน้ำปลา", "ปีกไก่ทอด", "เฟรนช์ฟรายส์", "ทอดมันปลา", "เปาะเปี๊ยะทอด"},
		"C05": {"บัวลอยไข่หวาน", "ข้าวเหนียวมะม่วง", "ทับทิมกรอบ", "ขนมปังปิ้งสังขยา", "ไอศกรีมกะทิ"},
		"C06": {"ชาไทยเย็น", "ชาเขียวเย็น", "กาแฟเย็น", "โอเลี้ยง", "น้ำมะนาวโซดา", "น้ำเปล่า", "โค้ก", "น้ำส้มคั้น"},
	}
	firstNames = []string{"สมชาย", "สมหญิง", "วิชัย", "มาลี", "ประเสริฐ", "สุดา", "อนุชา", "กัญญา", "ธนพล", "ปิยะนุช", "ณัฐวุฒิ", "พิมพ์ชนก", "ศักดิ์ชัย", "อรอุมา", "กิตติ", "จันทร์เพ็ญ"}
	lastNames  = []string{"ใจดี", "รักไทย", "ศรีสุข", "มั่นคง", "แก้วใส", "ทองดี", "บุญมา", "สายทอง", "พรหมมา", "วงศ์ใหญ่"}
)

func price(r *rand.Rand, cat string) int64 {
	switch cat {
	case "C06":
		return int64(15+r.IntN(8)*5) * 100
	case "C05":
		return int64(35+r.IntN(6)*5) * 100
	case "C03":
		return int64(80+r.IntN(17)*10) * 100
	}
	return int64(50+r.IntN(9)*5) * 100
}

func baht(s int64) string { return strconv.FormatFloat(float64(s)/100, 'f', 2, 64) }

func phone(r *rand.Rand, i int) string {
	return fmt.Sprintf("0%d%08d", []int{6, 8, 9}[i%3], (i*7919+r.IntN(97))%100000000)
}

func name(r *rand.Rand) string {
	return firstNames[r.IntN(len(firstNames))] + " " + lastNames[r.IntN(len(lastNames))]
}

// Template writes dir/ร้านจำลอง-template-v1.xlsx.
func Template(dir string, o Options) (string, error) {
	r := rand.New(rand.NewPCG(o.Seed, 1))
	wb := excelize.NewFile()
	defer wb.Close()
	rows := map[string][][]any{}

	for i, c := range categories {
		rows["categories"] = append(rows["categories"], []any{c.key, c.name, i + 1})
	}
	type item struct {
		key, cat string
		price    int64
	}
	var items []item
	n := 0
	for _, c := range categories {
		for _, d := range dishes[c.key] {
			n++
			it := item{fmt.Sprintf("M%03d", n), c.key, price(r, c.key)}
			items = append(items, it)
			rows["items"] = append(rows["items"], []any{it.key, it.cat, d, "", fmt.Sprintf("SKU-%03d", n), baht(it.price), "Y"})
		}
	}
	// Wrong on purpose: each should be rejected or warned about, with a reason.
	rows["items"] = append(rows["items"],
		[]any{"M901", "C01", "", "", "", "60", "Y"},                                          // no name
		[]any{"M902", "C03", "ต้มข่าไก่", "", "", "-20", "Y"},                                // negative price
		[]any{"M903", "C03", "แกงฮังเล", "", "", "ฟรี", "Y"},                                 // not a number
		[]any{"M904", "C99", "ข้าวซอย", "", "", "70", "Y"},                                   // unknown category
		[]any{"M001", "C01", "ข้าวกะเพรา (ซ้ำ)", "", "", "55", "Y"},                          // duplicate key
		[]any{"M905", "C04", `=HYPERLINK("http://evil.example","คลิก")`, "", "", "", "Y"},    // formula, no price
		[]any{"M906", "C06", "น้ำแข็งเปล่า", "", "", "0", "Y"},                               // zero price (warning)
		[]any{"M907", "C05", "ลอดช่องน้ำกะทิ", "", "", "๓๕", "Y"},                            // Thai digits: fine
		[]any{"M908", "C03", "ปลาช่อนลุยสวน", "เมนูพิเศษสั่งล่วงหน้า", "", "฿1,250.00", "N"}, // ฿ and comma: fine
	)
	for i, it := range items {
		if i%6 == 0 {
			rows["branch_prices"] = append(rows["branch_prices"], []any{it.key, TemplateBranch2, baht(it.price + 500), ""})
		}
		if i%17 == 0 {
			rows["branch_prices"] = append(rows["branch_prices"], []any{it.key, TemplateBranch1, "", "N"})
		}
	}
	rows["branch_prices"] = append(rows["branch_prices"],
		[]any{"M999", TemplateBranch1, "50", ""},                           // unknown item
		[]any{items[0].key, TemplateBranch2, baht(items[0].price * 3), ""}, // > 50% off (warning)
	)
	rows["modifier_groups"] = [][]any{{"G01", "ระดับความเผ็ด", 1, 1}, {"G02", "ท็อปปิ้ง", 0, 3}, {"G03", "ความหวาน", 0, 1}}
	rows["modifier_options"] = [][]any{
		{"O01", "G01", "ไม่เผ็ด", "0"}, {"O02", "G01", "เผ็ดน้อย", "0"}, {"O03", "G01", "เผ็ดกลาง", "0"}, {"O04", "G01", "เผ็ดมาก", "0"},
		{"O05", "G02", "ไข่ดาว", "10"}, {"O06", "G02", "ไข่เจียว", "15"}, {"O07", "G02", "กุ้งเพิ่ม", "30"},
		{"O08", "G03", "หวานน้อย", "0"}, {"O09", "G03", "ไม่หวาน", "0"},
		{"O99", "G99", "พิเศษ", "20"}, // unknown group
	}
	for _, it := range items {
		switch it.cat {
		case "C01", "C02", "C03":
			rows["item_modifiers"] = append(rows["item_modifiers"], []any{it.key, "G01"}, []any{it.key, "G02"})
		case "C06":
			rows["item_modifiers"] = append(rows["item_modifiers"], []any{it.key, "G03"})
		}
	}
	// A slice, not a map: the same seed must write the same file.
	for _, floor := range []struct {
		branch string
		tables int
	}{{TemplateBranch1, 20}, {TemplateBranch2, 12}} {
		b, count := floor.branch, floor.tables
		for i := 1; i <= count; i++ {
			zone := "ในร้าน"
			if i > count*3/4 {
				zone = "ระเบียง"
			}
			rows["tables"] = append(rows["tables"], []any{fmt.Sprintf("%s-T%02d", b, i), b, fmt.Sprintf("T%d", i), zone, []int{2, 4, 4, 6}[i%4]})
		}
	}
	rows["tables"] = append(rows["tables"],
		[]any{"ZZ-T01", "ZZ", "T1", "", 4},             // branch we don't have (database rejects)
		[]any{"BAD-T1", TemplateBranch1, "T99", "", 0}, // zero seats
		[]any{"DUP-T1", TemplateBranch1, "T1", "", 4},  // label already used in the branch
	)
	for i := 1; i <= o.Members; i++ {
		var consent any = ""
		if i%10 == 0 {
			consent = Start.AddDate(0, -r.IntN(12), -r.IntN(28)).Format("2006-01-02")
		}
		rows["members"] = append(rows["members"], []any{fmt.Sprintf("MB%05d", i), name(r), phone(r, i), r.IntN(400), consent})
	}
	rows["members"] = append(rows["members"],
		[]any{"MB90001", name(r), "12345", 10, ""},                // bad phone
		[]any{"MB90002", name(r), "0891112222", -5, ""},           // negative points
		[]any{"MB90003", name(r), rows["members"][0][2], 20, ""},  // same phone as MB00001 (warning)
		[]any{"MB90004", name(r), "๐๘๙๒๒๒๓๓๓๓", 15, "2569-01-15"}, // Thai digits and Buddhist year: fine
	)

	first := true
	for _, sh := range template.Sheets {
		if first {
			if err := wb.SetSheetName("Sheet1", sh.Name); err != nil {
				return "", err
			}
			first = false
		} else if _, err := wb.NewSheet(sh.Name); err != nil {
			return "", err
		}
		sw, err := wb.NewStreamWriter(sh.Name)
		if err != nil {
			return "", err
		}
		var titles, keys []any
		for _, c := range sh.Columns {
			keys = append(keys, c[0])
			titles = append(titles, c[1])
		}
		_ = sw.SetRow("A1", titles)
		_ = sw.SetRow("A2", keys)
		for i, row := range rows[sh.Kind] {
			cell, _ := excelize.CoordinatesToCellName(1, i+3)
			if err := sw.SetRow(cell, row); err != nil {
				return "", err
			}
		}
		if err := sw.Flush(); err != nil {
			return "", err
		}
	}
	path := filepath.Join(dir, "ร้านจำลอง-template-v1.xlsx")
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return "", err
	}
	return path, wb.SaveAs(path)
}

type loyItem struct {
	handle, name, cat, sku, variant string
	price                           int64
}

// Loyverse writes items.csv (UTF-8 with BOM), customers.csv (TIS-620, as Thai
// Excel saves it), receipts.csv and receipts_by_item.csv into dir.
func Loyverse(dir string, o Options) error {
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return err
	}
	r := rand.New(rand.NewPCG(o.Seed, 2))
	stores := []string{LoyStore1, LoyStore2}

	// ------------------------------------------------------------- items
	var variants []loyItem
	head := []string{"Handle", "SKU", "Name", "Category", "Description", "Sold by weight", "Option 1 name", "Option 1 value",
		"Option 2 name", "Option 2 value", "Option 3 name", "Option 3 value", "Default price", "Cost", "Barcode", "Track stock"}
	for _, s := range append(stores, LoyClosed) {
		head = append(head, "Available for sale ["+s+"]", "Price ["+s+"]")
	}
	head = append(head, `Modifier - "ท็อปปิ้ง"`, `Modifier - "ระดับความหวาน"`)
	var itemRows [][]string
	n := 0
	for _, c := range categories {
		for di, d := range dishes[c.key] {
			if di%2 == 1 && c.key != "C06" {
				continue // a smaller menu than the template shop
			}
			n++
			h := fmt.Sprintf("item-%03d", n)
			base := price(r, c.key)
			vs := []struct {
				v string
				p int64
			}{{"", base}}
			if c.key == "C01" || c.key == "C02" {
				vs = []struct {
					v string
					p int64
				}{{"ธรรมดา", base}, {"พิเศษ", base + 1000}}
			}
			for vi, v := range vs {
				sku := fmt.Sprintf("%d%02d", 10000+n, vi)
				li := loyItem{h, d, c.name, sku, v.v, v.p}
				variants = append(variants, li)
				row := []string{h, sku, "", "", "", "N", "", "", "", "", "", "", baht(v.p), "", "", "N"}
				if vi == 0 {
					row[2], row[3] = d, c.name
				}
				if v.v != "" {
					row[6], row[7] = "ขนาด", v.v
				}
				for si := range 3 {
					avail, p := "Y", baht(v.p)
					if si == 1 && n%5 == 0 {
						p = baht(v.p + 500) // Siam costs a bit more
					}
					if si == 0 && n%13 == 0 {
						avail = "N"
					}
					row = append(row, avail, p)
				}
				top, sweet := "N", "N"
				if c.key == "C01" || c.key == "C02" {
					top = "Y"
				}
				if c.key == "C06" {
					sweet = "Y"
				}
				row = append(row, top, sweet)
				itemRows = append(itemRows, row)
			}
		}
	}
	bad := make([]string, len(head))
	copy(bad, []string{"item-901", "99901", "", "ข้าวราด", "", "N", "", "", "", "", "", "", "45"}) // no name
	itemRows = append(itemRows, bad)
	bad2 := make([]string, len(head))
	copy(bad2, []string{"item-902", "99902", "ข้าวต้มปลา", "ข้าวราด", "", "N", "", "", "", "", "", "", "สี่สิบ"}) // price not a number
	itemRows = append(itemRows, bad2)
	if err := writeCSV(filepath.Join(dir, "items.csv"), head, itemRows, "utf-8-bom"); err != nil {
		return err
	}

	// ------------------------------------------------------------- customers
	members := o.Members * 3 / 2
	cr := rand.New(rand.NewPCG(o.Seed, 3))
	var custRows [][]string
	var custNames []string
	for i := 1; i <= members; i++ {
		nm := name(cr)
		custNames = append(custNames, nm)
		custRows = append(custRows, []string{nm, "", phone(cr, i+50000), "", "", "", "", "TH", fmt.Sprintf("CUS%05d", i),
			strconv.Itoa(cr.IntN(600)), "", "", "", strconv.Itoa(1 + cr.IntN(40)), ""})
	}
	custRows = append(custRows,
		[]string{name(cr), "", "+1 555 0100", "", "", "", "", "US", "CUS90001", "10", "", "", "", "1", ""},  // not a Thai number
		[]string{name(cr), "", custRows[0][2], "", "", "", "", "TH", "CUS90002", "30", "", "", "", "2", ""}, // duplicate phone
	)
	if err := writeCSV(filepath.Join(dir, "customers.csv"), []string{"Customer name", "Email", "Phone", "Address", "City",
		"Province / State", "Postal code", "Country", "Customer code", "Points balance", "Note", "First visit", "Last visit",
		"Total visits", "Total spent"}, custRows, "tis-620"); err != nil {
		return err
	}

	// ------------------------------------------------------------- receipts
	rf, err := os.Create(filepath.Join(dir, "receipts.csv"))
	if err != nil {
		return err
	}
	defer rf.Close()
	lf, err := os.Create(filepath.Join(dir, "receipts_by_item.csv"))
	if err != nil {
		return err
	}
	defer lf.Close()
	rw, lw := csv.NewWriter(rf), csv.NewWriter(lf)
	_ = rw.Write([]string{"Date", "Receipt number", "Receipt type", "Gross sales", "Discounts", "Net sales", "Taxes",
		"Total collected", "Cost of goods", "Gross profit", "Payment type", "Description", "Dining option", "POS", "Store",
		"Cashier name", "Customer name", "Customer contacts", "Status"})
	_ = lw.Write([]string{"Date", "Receipt number", "Receipt type", "Category", "SKU", "Item", "Variant", "Modifiers applied",
		"Quantity", "Gross sales", "Discounts", "Net sales", "Cost of goods", "Gross profit", "Taxes", "POS", "Store",
		"Cashier name", "Customer name", "Customer contacts", "Comment", "Status"})
	payments := []string{"Cash", "Cash", "Cash", "QR PromptPay", "QR PromptPay", "Card", "LINE Pay"}
	allStores := append(append([]string{}, stores...), LoyClosed)
	for si, store := range allStores {
		seq := 0
		for day := range o.Days {
			if store == LoyClosed && day >= 30 {
				break // closed a month in: not migrated
			}
			dr := rand.New(rand.NewPCG(o.Seed, uint64(1000+si*100000+day)))
			date := Start.AddDate(0, 0, day)
			bills := o.BillsPerDay * (8 + dr.IntN(5)) / 10
			if wd := date.Weekday(); wd == time.Saturday || wd == time.Sunday {
				bills = bills * 13 / 10
			}
			for b := range bills {
				seq++
				no := fmt.Sprintf("%d-%05d", si+1, seq)
				hour := []int{11, 11, 12, 12, 12, 13, 13, 17, 18, 18, 19, 19, 20}[dr.IntN(13)]
				at := date.Add(time.Duration(hour)*time.Hour + time.Duration(dr.IntN(60))*time.Minute + time.Duration(b%60)*time.Second)
				typ, status := "Sale", "Closed"
				if dr.IntN(100) == 0 {
					typ = "Refund"
				}
				if dr.IntN(250) == 0 {
					status = "Cancelled"
				}
				var gross int64
				lines := 1 + dr.IntN(4)
				for range lines {
					v := variants[dr.IntN(len(variants))]
					qty := 1 + dr.IntN(2)
					sku, item, variant := v.sku, v.name, v.variant
					if dr.IntN(60) == 0 {
						sku, item, variant = "OLD-01", "ข้าวมันไก่ทอด (เลิกขาย)", "" // no longer on the menu
					}
					amount := v.price * int64(qty)
					gross += amount
					_ = lw.Write([]string{at.Format("2006-01-02 15:04:05"), no, typ, v.cat, sku, item, variant, "",
						strconv.Itoa(qty), baht(amount), "0.00", baht(amount), "", "", "", "POS 1", store, "แคชเชียร์", "", "", "", status})
				}
				var disc int64
				if dr.IntN(20) == 0 {
					disc = gross / 10
				}
				net := gross - disc
				vat := net * 7 / 107
				_ = rw.Write([]string{at.Format("2006-01-02 15:04:05"), no, typ, baht(gross), baht(disc), baht(net), baht(vat),
					baht(net), "", "", payments[dr.IntN(len(payments))], "", "ทานที่ร้าน", "POS 1", store, "แคชเชียร์",
					custNames[dr.IntN(len(custNames))], "", status})
			}
		}
		if si == 0 {
			// A line whose bill is missing from receipts.csv, and a duplicated receipt row.
			_ = lw.Write([]string{Start.Format("2006-01-02 15:04:05"), "9-99999", "Sale", "", "10001 00", "ข้าวกะเพรา", "", "",
				"1", "50.00", "0.00", "50.00", "", "", "", "POS 1", store, "", "", "", "", "Closed"})
			_ = rw.Write([]string{Start.Format("2006-01-02 15:04:05"), "1-00001", "Sale", "10.00", "0", "10.00", "0.65", "10.00",
				"", "", "Cash", "", "", "POS 1", store, "", "", "", "Closed"})
		}
	}
	rw.Flush()
	lw.Flush()
	if err := rw.Error(); err != nil {
		return err
	}
	return lw.Error()
}

func writeCSV(path string, head []string, rows [][]string, enc string) error {
	f, err := os.Create(path)
	if err != nil {
		return err
	}
	defer f.Close()
	var w io.Writer = f
	switch enc {
	case "utf-8-bom":
		_, _ = f.Write([]byte{0xEF, 0xBB, 0xBF})
	case "tis-620":
		w = charmap.Windows874.NewEncoder().Writer(f)
	}
	cw := csv.NewWriter(w)
	_ = cw.Write(head)
	for _, r := range rows {
		if err := cw.Write(r); err != nil {
			return err
		}
	}
	cw.Flush()
	return cw.Error()
}
