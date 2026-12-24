// Package loyverse reads a Loyverse back-office export:
//
//	items.csv              Items export: one row per variant, rows of one item share a Handle
//	customers.csv          Customers export
//	receipts.csv           Receipts: one row per bill, with the payment type
//	receipts_by_item.csv   Receipts by item: one row per line of a bill
//
// Column names follow Loyverse's documented exports. They have not been checked
// against a real shop's files yet; the golden test pins what we expect.
//
// What the export does not carry, and how we cover it:
//   - Modifier options: the items file only says which modifier sets an item
//     uses ("Modifier - <name>" = Y). Options and prices come from mapping.yaml.
//   - Variants become one modifier group per item (pick one), priced as the
//     difference from the cheapest variant.
//   - Store names become our branch codes through mapping.yaml.
package loyverse

import (
	"cmp"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"time"

	"github.com/techanapdev/restaurant-management/tools/migrator/internal/canon"
	"github.com/techanapdev/restaurant-management/tools/migrator/internal/mapping"
	"github.com/techanapdev/restaurant-management/tools/migrator/internal/norm"
	"github.com/techanapdev/restaurant-management/tools/migrator/internal/source"
)

type Adapter struct{}

func (Adapter) Name() string { return "loyverse" }

var inputs = []struct{ name, kind string }{
	{"items.csv", "items"}, {"customers.csv", "customers"},
	{"receipts.csv", "receipts"}, {"receipts_by_item.csv", "lines"},
}

func (Adapter) Files(dir string) ([]source.File, error) {
	var files []source.File
	for _, in := range inputs {
		p := filepath.Join(dir, in.name)
		if _, err := os.Stat(p); err == nil {
			files = append(files, source.File{Path: p, Kind: in.kind, HeaderRow: 1})
		}
	}
	if len(files) == 0 {
		return nil, fmt.Errorf("no Loyverse export files in %s (expected %s, …)", dir, inputs[0].name)
	}
	return files, nil
}

// Parsed rows handed to the collector.
type itemRow struct {
	canon.Ref
	Handle, SKU, Name, Category, Description string
	Options                                  []string // variant option values (Option 1..3 value)
	OptionNames                              []string
	Price                                    int64
	OpenPrice                                bool
	Stores                                   map[string]storeCell
	Modifiers                                []string
}

type storeCell struct {
	Price     *int64
	Available *bool
}

type receipt struct {
	canon.Ref
	No, Type, Status, Store, Payment string
	At                               time.Time
	Gross, Discount, Taxes, Total    int64
}

type line struct {
	canon.Ref
	ReceiptNo, SKU, Item, Variant string
	QtyMilli, Gross, Discount     int64
}

var (
	storeCol    = regexp.MustCompile(`^(Price|Available for sale) \[(.+)\]$`)
	modifierCol = regexp.MustCompile(`^Modifier - "(.+)"$`)
)

func (Adapter) Parse(r source.RawRow) ([]source.Part, []canon.Issue) {
	bad := func(entity, key, reason string) ([]source.Part, []canon.Issue) {
		return nil, []canon.Issue{source.Issue(r, canon.Error, entity, key, reason)}
	}
	switch r.Kind {
	case "items":
		h := r.Get("Handle")
		if h == "" {
			return bad(canon.Items, "", "ไม่มี Handle")
		}
		it := itemRow{Ref: r.Ref(), Handle: h, SKU: r.Get("SKU"), Name: r.Get("Name"), Category: r.Get("Category"),
			Description: r.Get("Description"), Stores: map[string]storeCell{}}
		for i := 1; i <= 3; i++ {
			if v := r.Get(fmt.Sprintf("Option %d value", i)); v != "" {
				it.Options = append(it.Options, v)
				it.OptionNames = append(it.OptionNames, r.Get(fmt.Sprintf("Option %d name", i)))
			}
		}
		if s := r.Get("Default price"); s == "" {
			it.OpenPrice = true
		} else if p, err := norm.Satang(s); err != nil || p < 0 {
			return bad(canon.Items, h, "ราคาไม่ถูกต้อง: "+s)
		} else {
			it.Price = p
		}
		for col, v := range r.Cells {
			v = norm.Text(v)
			if m := storeCol.FindStringSubmatch(col); m != nil {
				c := it.Stores[m[2]]
				if m[1] == "Price" && v != "" {
					if p, err := norm.Satang(v); err == nil && p >= 0 {
						c.Price = &p
					}
				} else if m[1] == "Available for sale" && v != "" {
					a := norm.Bool(v, true)
					c.Available = &a
				}
				it.Stores[m[2]] = c
			} else if m := modifierCol.FindStringSubmatch(col); m != nil && norm.Bool(v, false) {
				it.Modifiers = append(it.Modifiers, m[1])
			}
		}
		slices.Sort(it.Modifiers)
		return []source.Part{it}, nil

	case "customers":
		key := cmp.Or(r.Get("Customer code"), r.Get("Phone"))
		if key == "" {
			return bad(canon.Members, "", "ไม่มีรหัสลูกค้าหรือเบอร์")
		}
		phone, err := norm.Phone(r.Get("Phone"))
		if err != nil {
			return bad(canon.Members, key, "เบอร์โทรไม่ถูกต้อง")
		}
		points := 0
		if s := r.Get("Points balance"); s != "" {
			n, err := norm.Int(s)
			if err != nil || n < 0 {
				return bad(canon.Members, key, "แต้มไม่ถูกต้อง")
			}
			points = n
		}
		// Loyverse has no marketing-consent field: no consent is assumed (PDPA).
		return []source.Part{canon.Member{Ref: r.Ref(), Key: key, Name: r.Get("Customer name"), Phone: phone, Points: points}}, nil

	case "receipts":
		no := r.Get("Receipt number")
		at, err := norm.Time(r.Get("Date"))
		if no == "" || err != nil {
			return bad(canon.Sales, no, "บิลไม่มีเลขที่หรือวันเวลาอ่านไม่ได้")
		}
		rc := receipt{Ref: r.Ref(), No: no, Type: r.Get("Receipt type"), Status: r.Get("Status"), Store: r.Get("Store"),
			Payment: r.Get("Payment type"), At: at}
		for _, f := range []struct {
			col string
			dst *int64
		}{{"Gross sales", &rc.Gross}, {"Discounts", &rc.Discount}, {"Taxes", &rc.Taxes}, {"Total collected", &rc.Total}} {
			if s := r.Get(f.col); s != "" {
				v, err := norm.Satang(s)
				if err != nil {
					return bad(canon.Sales, no, f.col+" อ่านไม่ได้: "+s)
				}
				*f.dst = v
			}
		}
		return []source.Part{rc}, nil

	case "lines":
		no := r.Get("Receipt number")
		if no == "" {
			return bad(canon.Sales, "", "รายการขายไม่มีเลขที่บิล")
		}
		q, err := norm.Milli(r.Get("Quantity"))
		if err != nil || q == 0 {
			return bad(canon.Sales, no, "จำนวนไม่ถูกต้อง: "+r.Get("Quantity"))
		}
		ln := line{Ref: r.Ref(), ReceiptNo: no, SKU: r.Get("SKU"), Item: r.Get("Item"), Variant: r.Get("Variant"), QtyMilli: q}
		if ln.Gross, err = norm.Satang(r.Get("Gross sales")); err != nil {
			return bad(canon.Sales, no, "ยอดรายการอ่านไม่ได้: "+r.Get("Gross sales"))
		}
		if s := r.Get("Discounts"); s != "" {
			ln.Discount, _ = norm.Satang(s)
		}
		return []source.Part{ln}, nil
	}
	return nil, nil
}

func (Adapter) NewCollector(m *mapping.Mapping) source.Collector {
	return &collector{m: m, receipts: map[string]receipt{}}
}

type collector struct {
	m        *mapping.Mapping
	items    []itemRow
	members  []canon.Member
	receipts map[string]receipt
	dupNos   []receipt
	lines    []line
}

func (c *collector) Add(p source.Part) {
	switch v := p.(type) {
	case itemRow:
		c.items = append(c.items, v)
	case canon.Member:
		c.members = append(c.members, v)
	case receipt:
		// Rows arrive in any order, so "the first row wins" goes by its place in the file.
		if kept, dup := c.receipts[v.No]; dup {
			if byRef(kept.Ref, v.Ref) <= 0 {
				kept, v = v, kept
			}
			c.dupNos = append(c.dupNos, kept)
		}
		c.receipts[v.No] = v
	case line:
		c.lines = append(c.lines, v)
	}
}

// clip shortens a name we made up ourselves to what the shop's table holds.
func clip(s string, n int) string {
	if r := []rune(s); len(r) > n {
		return string(r[:n-1]) + "…"
	}
	return s
}

func byRef(a, b canon.Ref) int { return cmp.Or(cmp.Compare(a.File, b.File), cmp.Compare(a.Row, b.Row)) }

func (c *collector) Finish() (*canon.Dataset, []canon.Issue, mapping.Missing) {
	ds := &canon.Dataset{Members: c.members}
	var issues []canon.Issue
	var miss mapping.Missing
	missingBranch := map[string]bool{}
	branch := func(store string) (code string, ok bool) {
		code, known := c.m.Branches[store]
		if !known || code == "" {
			missingBranch[store] = true
			return "", false
		}
		return code, code != mapping.Skip
	}

	// ------------------------------------------------------------- menu
	slices.SortFunc(c.items, func(a, b itemRow) int { return byRef(a.Ref, b.Ref) })
	byHandle := map[string][]itemRow{}
	var handles []string
	for _, it := range c.items {
		if _, seen := byHandle[it.Handle]; !seen {
			handles = append(handles, it.Handle)
		}
		byHandle[it.Handle] = append(byHandle[it.Handle], it)
	}
	cats := map[string]bool{}
	skuToItem := map[string]string{}
	nameToItem := map[string]string{}
	missingMod := map[string]bool{}
	usedMods := map[string]bool{}
	for _, h := range handles {
		rows := byHandle[h]
		first := rows[0]
		if first.Name == "" {
			issues = append(issues, canon.Issue{Level: canon.Error, Entity: canon.Items, File: first.File, Row: first.Row, Key: h, Reason: "ไม่มีชื่อเมนู"})
			continue
		}
		base := slices.MinFunc(rows, func(a, b itemRow) int { return cmp.Compare(a.Price, b.Price) })
		item := canon.Item{Ref: first.Ref, Key: h, Name: first.Name, Description: first.Description, SKU: base.SKU,
			Price: base.Price, Available: true, Sort: first.Row}
		if first.Category != "" {
			item.CategoryKey = "cat:" + first.Category
			cats[first.Category] = true
		}
		if first.OpenPrice {
			issues = append(issues, canon.Issue{Level: canon.Warning, Entity: canon.Items, File: first.File, Row: first.Row, Key: h,
				Reason: "เมนูราคาเปิด (ไม่มีราคาตั้งต้น) นำเข้าเป็น 0 บาท"})
		}
		ds.Items = append(ds.Items, item)
		nameToItem[first.Name] = h
		for _, r := range rows {
			if r.SKU != "" {
				skuToItem[r.SKU] = h
			}
		}
		// Variants: one required group per item.
		if len(rows) > 1 {
			gk := h + "#variant"
			ds.Groups = append(ds.Groups, canon.ModifierGroup{Ref: first.Ref, Key: gk,
				Name: clip(cmp.Or(strings.Join(first.OptionNames, " / "), "ตัวเลือก")+" ("+first.Name+")", 60), Min: 1, Max: 1, Sort: first.Row})
			for i, r := range rows {
				ds.Options = append(ds.Options, canon.ModifierOption{Ref: r.Ref, Key: fmt.Sprintf("%s#%d", gk, i+1), GroupKey: gk,
					Name: cmp.Or(strings.Join(r.Options, " / "), r.SKU), Delta: r.Price - base.Price, Sort: i})
			}
			ds.ItemModifiers = append(ds.ItemModifiers, canon.ItemModifier{ItemKey: h, GroupKey: gk, Sort: 0})
		}
		// Store prices of the base variant.
		stores := make([]string, 0, len(base.Stores))
		for s := range base.Stores {
			stores = append(stores, s)
		}
		slices.Sort(stores)
		for _, s := range stores {
			cell := base.Stores[s]
			code, ok := branch(s)
			if !ok {
				continue
			}
			bp := canon.BranchPrice{Ref: base.Ref, ItemKey: h, Branch: code}
			if cell.Price != nil && *cell.Price != base.Price {
				bp.Price = cell.Price
			}
			if cell.Available != nil && !*cell.Available {
				bp.Available = cell.Available
			}
			if bp.Price != nil || bp.Available != nil {
				ds.Prices = append(ds.Prices, bp)
			}
		}
		for i, name := range first.Modifiers {
			if _, ok := c.m.Modifiers[name]; !ok {
				missingMod[name] = true
				continue
			}
			usedMods[name] = true
			ds.ItemModifiers = append(ds.ItemModifiers, canon.ItemModifier{ItemKey: h, GroupKey: "mod:" + name, Sort: i + 1})
		}
	}
	for name := range cats {
		ds.Categories = append(ds.Categories, canon.Category{Key: "cat:" + name, Name: name})
	}
	slices.SortFunc(ds.Categories, func(a, b canon.Category) int { return cmp.Compare(a.Name, b.Name) })
	for i := range ds.Categories {
		ds.Categories[i].Sort = i + 1
	}
	for name := range usedMods {
		spec := c.m.Modifiers[name]
		gk := "mod:" + name
		ds.Groups = append(ds.Groups, canon.ModifierGroup{Key: gk, Name: name, Min: spec.Min, Max: max(spec.Max, 1)})
		for i, o := range spec.Options {
			d, err := norm.Satang(o.Price)
			if o.Name == "" || err != nil {
				issues = append(issues, canon.Issue{Level: canon.Error, Entity: canon.Modifiers, File: "mapping.yaml", Key: gk,
					Reason: "ตัวเลือกใน mapping.yaml ต้องมีชื่อและราคา"})
				continue
			}
			ds.Options = append(ds.Options, canon.ModifierOption{Key: fmt.Sprintf("%s#%d", gk, i+1), GroupKey: gk, Name: o.Name, Delta: d, Sort: i})
		}
	}

	// ------------------------------------------------------------- sales
	for _, d := range c.dupNos {
		issues = append(issues, canon.Issue{Level: canon.Error, Entity: canon.Sales, File: d.File, Row: d.Row, Key: d.No, Reason: "เลขที่บิลซ้ำ"})
	}
	nos := make([]string, 0, len(c.receipts))
	for no := range c.receipts {
		nos = append(nos, no)
	}
	slices.SortFunc(nos, func(a, b string) int { return byRef(c.receipts[a].Ref, c.receipts[b].Ref) })
	kept := map[string]bool{}
	skipped := map[string]bool{}
	unknownPay := map[string]bool{}
	for _, no := range nos {
		r := c.receipts[no]
		if strings.EqualFold(r.Status, "Cancelled") {
			skipped[no] = true
			continue
		}
		code, ok := branch(r.Store)
		if !ok {
			skipped[no] = true
			continue
		}
		pay := c.m.Payments[r.Payment]
		if pay == "" {
			pay = mapping.GuessPayment(r.Payment)
		}
		if pay == "" {
			unknownPay[r.Payment] = true
			pay = "other"
		}
		status := "paid"
		if strings.EqualFold(r.Type, "Refund") {
			status = "refunded"
		}
		ds.Sales = append(ds.Sales, canon.Sale{Ref: r.Ref, Key: no, Branch: code, BillNo: no, SoldAt: r.At,
			Subtotal: r.Gross, Discount: r.Discount, VAT: r.Taxes, Total: r.Total, Payment: pay, Status: status})
		kept[no] = true
	}
	slices.SortFunc(c.lines, func(a, b line) int { return byRef(a.Ref, b.Ref) })
	lineNo := map[string]int{}
	unmatched := 0
	orphans := 0
	for _, l := range c.lines {
		if !kept[l.ReceiptNo] {
			if !skipped[l.ReceiptNo] {
				orphans++
				if orphans <= 50 {
					issues = append(issues, canon.Issue{Level: canon.Error, Entity: canon.Sales, File: l.File, Row: l.Row, Key: l.ReceiptNo,
						Reason: "รายการขายอ้างบิลที่ไม่มีในไฟล์ receipts"})
				}
			}
			continue
		}
		lineNo[l.ReceiptNo]++
		item := skuToItem[l.SKU]
		if item == "" {
			item = nameToItem[l.Item]
		}
		if item == "" {
			unmatched++
		}
		name := l.Item
		if l.Variant != "" {
			name += " (" + l.Variant + ")"
		}
		ds.Lines = append(ds.Lines, canon.SaleLine{SaleKey: l.ReceiptNo, LineNo: lineNo[l.ReceiptNo], ItemKey: item, Name: name,
			QtyMilli: l.QtyMilli, UnitPrice: l.Gross * 1000 / l.QtyMilli, Amount: l.Gross - l.Discount})
	}
	if orphans > 50 {
		issues = append(issues, canon.Issue{Level: canon.Error, Entity: canon.Sales, Reason: fmt.Sprintf("และรายการขายที่ไม่มีบิลอีก %d แถว", orphans-50)})
	}
	if unmatched > 0 {
		issues = append(issues, canon.Issue{Level: canon.Warning, Entity: canon.Sales,
			Reason: fmt.Sprintf("%d รายการขายจับคู่กับเมนูไม่ได้ (เมนูเลิกขายแล้ว?) เก็บเป็นชื่อเดิม", unmatched)})
	}
	if len(skipped) > 0 {
		issues = append(issues, canon.Issue{Level: canon.Warning, Entity: canon.Sales,
			Reason: fmt.Sprintf("ข้าม %d บิล (ยกเลิก หรือสาขาที่ไม่ได้ย้าย)", len(skipped))})
	}
	for p := range unknownPay {
		miss.Payments = append(miss.Payments, p)
		issues = append(issues, canon.Issue{Level: canon.Warning, Entity: canon.Sales, File: "mapping.yaml", Key: p,
			Reason: "ไม่รู้ว่าวิธีชำระ \"" + p + "\" คืออะไร บันทึกเป็น other (ระบุใน mapping.yaml ได้)"})
	}
	for s := range missingBranch {
		miss.Branches = append(miss.Branches, s)
	}
	for name := range missingMod {
		miss.Modifiers = append(miss.Modifiers, name)
	}
	slices.Sort(miss.Branches)
	slices.Sort(miss.Payments)
	slices.Sort(miss.Modifiers)
	for _, s := range miss.Branches {
		issues = append(issues, canon.Issue{Level: canon.Error, Entity: canon.Sales, File: "mapping.yaml", Key: s,
			Reason: "ยังไม่ได้บอกว่าร้าน/สาขา \"" + s + "\" คือสาขาไหนของเรา (ใส่ \"-\" ถ้าไม่ย้าย)"})
	}
	for _, name := range miss.Modifiers {
		issues = append(issues, canon.Issue{Level: canon.Warning, Entity: canon.Modifiers, File: "mapping.yaml", Key: name,
			Reason: "ไฟล์ export ไม่มีรายการตัวเลือกของชุด \"" + name + "\" ให้กรอกใน mapping.yaml ไม่งั้นเมนูจะไม่มีตัวเลือกนี้"})
	}
	return ds, issues, miss
}
