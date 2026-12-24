package pipeline

import (
	"cmp"
	"fmt"
	"slices"
	"unicode/utf8"

	"github.com/techanapdev/restaurant-management/tools/migrator/internal/canon"
)

func issue(level canon.Level, entity string, ref canon.Ref, key, reason string) canon.Issue {
	return canon.Issue{Level: level, Entity: entity, File: ref.File, Row: ref.Row, Key: key, Reason: reason}
}

func byRef(a, b canon.Ref) int { return cmp.Or(cmp.Compare(a.File, b.File), cmp.Compare(a.Row, b.Row)) }

// Check applies the rules that need the whole dataset, drops rows that fail,
// and sorts everything so the same files always give the same output.
func Check(d *canon.Dataset) []canon.Issue {
	var out []canon.Issue

	slices.SortStableFunc(d.Categories, func(a, b canon.Category) int { return cmp.Or(byRef(a.Ref, b.Ref), cmp.Compare(a.Key, b.Key)) })
	slices.SortStableFunc(d.Groups, func(a, b canon.ModifierGroup) int { return cmp.Or(byRef(a.Ref, b.Ref), cmp.Compare(a.Key, b.Key)) })
	slices.SortStableFunc(d.Options, func(a, b canon.ModifierOption) int { return cmp.Or(byRef(a.Ref, b.Ref), cmp.Compare(a.Key, b.Key)) })
	slices.SortStableFunc(d.Items, func(a, b canon.Item) int { return cmp.Or(byRef(a.Ref, b.Ref), cmp.Compare(a.Key, b.Key)) })
	slices.SortStableFunc(d.Prices, func(a, b canon.BranchPrice) int {
		return cmp.Or(byRef(a.Ref, b.Ref), cmp.Compare(a.ItemKey, b.ItemKey), cmp.Compare(a.Branch, b.Branch))
	})
	slices.SortStableFunc(d.ItemModifiers, func(a, b canon.ItemModifier) int {
		return cmp.Or(cmp.Compare(a.ItemKey, b.ItemKey), cmp.Compare(a.Sort, b.Sort), cmp.Compare(a.GroupKey, b.GroupKey))
	})
	slices.SortStableFunc(d.Tables, func(a, b canon.Table) int { return byRef(a.Ref, b.Ref) })
	slices.SortStableFunc(d.Members, func(a, b canon.Member) int { return byRef(a.Ref, b.Ref) })
	slices.SortStableFunc(d.Sales, func(a, b canon.Sale) int { return byRef(a.Ref, b.Ref) })
	slices.SortStableFunc(d.Lines, func(a, b canon.SaleLine) int {
		return cmp.Or(cmp.Compare(a.SaleKey, b.SaleKey), cmp.Compare(a.LineNo, b.LineNo))
	})

	// Duplicate keys: the first row wins, later ones are errors.
	d.Categories = dedupe(d.Categories, func(c canon.Category) (string, canon.Ref) { return c.Key, c.Ref }, canon.Categories, &out, "รหัสหมวดซ้ำ")
	d.Groups = dedupe(d.Groups, func(g canon.ModifierGroup) (string, canon.Ref) { return g.Key, g.Ref }, canon.Modifiers, &out, "รหัสกลุ่มตัวเลือกซ้ำ")
	d.Options = dedupe(d.Options, func(o canon.ModifierOption) (string, canon.Ref) { return o.Key, o.Ref }, canon.Modifiers, &out, "รหัสตัวเลือกซ้ำ")
	d.Items = dedupe(d.Items, func(i canon.Item) (string, canon.Ref) { return i.Key, i.Ref }, canon.Items, &out, "รหัสเมนูซ้ำ")
	d.Tables = dedupe(d.Tables, func(t canon.Table) (string, canon.Ref) { return t.Key, t.Ref }, canon.Tables, &out, "รหัสโต๊ะซ้ำ")
	d.Members = dedupe(d.Members, func(m canon.Member) (string, canon.Ref) { return m.Key, m.Ref }, canon.Members, &out, "รหัสสมาชิกซ้ำ")
	d.Sales = dedupe(d.Sales, func(s canon.Sale) (string, canon.Ref) { return s.Key, s.Ref }, canon.Sales, &out, "เลขที่บิลซ้ำ")
	d.Prices = dedupe(d.Prices, func(p canon.BranchPrice) (string, canon.Ref) { return p.ItemKey + "@" + p.Branch, p.Ref },
		canon.Items, &out, "ราคาสาขาซ้ำ (เมนูและสาขาเดียวกัน)")
	linked := map[string]bool{}
	d.ItemModifiers = slices.DeleteFunc(d.ItemModifiers, func(l canon.ItemModifier) bool {
		k := l.ItemKey + "/" + l.GroupKey
		dup := linked[k]
		linked[k] = true
		return dup
	})

	limits(d, &out)

	// References.
	cats := set(d.Categories, func(c canon.Category) string { return c.Key })
	groups := set(d.Groups, func(g canon.ModifierGroup) string { return g.Key })
	d.Options = slices.DeleteFunc(d.Options, func(o canon.ModifierOption) bool {
		if !groups[o.GroupKey] {
			out = append(out, issue(canon.Error, canon.Modifiers, o.Ref, o.Key, "ไม่พบกลุ่มตัวเลือก "+o.GroupKey))
			return true
		}
		return false
	})
	type catName struct{ cat, name string }
	seenName := map[catName]bool{}
	d.Items = slices.DeleteFunc(d.Items, func(i canon.Item) bool {
		if i.CategoryKey != "" && !cats[i.CategoryKey] {
			out = append(out, issue(canon.Error, canon.Items, i.Ref, i.Key, "ไม่พบหมวด "+i.CategoryKey))
			return true
		}
		if i.Price == 0 {
			out = append(out, issue(canon.Warning, canon.Items, i.Ref, i.Key, "ราคา 0 บาท"))
		}
		k := catName{i.CategoryKey, i.Name}
		if seenName[k] {
			out = append(out, issue(canon.Warning, canon.Items, i.Ref, i.Key, "ชื่อเมนูซ้ำในหมวดเดียวกัน: "+i.Name))
		}
		seenName[k] = true
		return false
	})
	items := map[string]canon.Item{}
	for _, i := range d.Items {
		items[i.Key] = i
	}
	d.Prices = slices.DeleteFunc(d.Prices, func(p canon.BranchPrice) bool {
		it, ok := items[p.ItemKey]
		if !ok {
			out = append(out, issue(canon.Error, canon.Items, p.Ref, p.ItemKey, "ราคาสาขาอ้างเมนูที่ไม่มี"))
			return true
		}
		if p.Price != nil && it.Price > 0 {
			diff := *p.Price - it.Price
			if diff*2 > it.Price || -diff*2 > it.Price {
				out = append(out, issue(canon.Warning, canon.Items, p.Ref, p.ItemKey,
					fmt.Sprintf("ราคาสาขา %s ต่างจากราคาหลักเกิน 50%%", p.Branch)))
			}
		}
		return false
	})
	d.ItemModifiers = slices.DeleteFunc(d.ItemModifiers, func(l canon.ItemModifier) bool {
		_, ok := items[l.ItemKey]
		if !ok || !groups[l.GroupKey] {
			out = append(out, canon.Issue{Level: canon.Error, Entity: canon.Items, Key: l.ItemKey,
				Reason: "เมนู-ตัวเลือกอ้างเมนูหรือกลุ่มที่ไม่มี (" + l.ItemKey + " / " + l.GroupKey + ")"})
			return true
		}
		return false
	})

	// Tables: one label per branch.
	type branchLabel struct{ branch, label string }
	labels := map[branchLabel]bool{}
	d.Tables = slices.DeleteFunc(d.Tables, func(t canon.Table) bool {
		k := branchLabel{t.Branch, t.Label}
		if labels[k] {
			out = append(out, issue(canon.Error, canon.Tables, t.Ref, t.Key, "ชื่อโต๊ะซ้ำในสาขาเดียวกัน: "+t.Label))
			return true
		}
		labels[k] = true
		return false
	})

	// Members: one per phone (the shop decides about merging points).
	phones := map[string]int{}
	d.Members = slices.DeleteFunc(d.Members, func(m canon.Member) bool {
		if first, dup := phones[m.Phone]; dup {
			out = append(out, issue(canon.Warning, canon.Members, m.Ref, m.Key,
				fmt.Sprintf("เบอร์ซ้ำกับสมาชิกแถว %d นำเข้าเฉพาะคนแรก (แต้มไม่ได้รวม)", first)))
			return true
		}
		phones[m.Phone] = m.Row
		return false
	})

	// Sales: lines need their bill, and bills should add up.
	sales := map[string]*canon.Sale{}
	for i := range d.Sales {
		sales[d.Sales[i].Key] = &d.Sales[i]
	}
	sum := map[string]int64{}
	d.Lines = slices.DeleteFunc(d.Lines, func(l canon.SaleLine) bool {
		if sales[l.SaleKey] == nil {
			return true // reported by the adapter
		}
		sum[l.SaleKey] += l.Amount
		return false
	})
	// Lines add up to the bill either after its discount (discount spread over
	// lines) or before it (discount kept on the bill); a baht of rounding is fine.
	mismatch := 0
	for _, s := range d.Sales {
		if got, ok := sum[s.Key]; ok && abs(got-(s.Subtotal-s.Discount)) > 100 && abs(got-s.Subtotal) > 100 {
			mismatch++
			if mismatch <= 20 {
				out = append(out, issue(canon.Warning, canon.Sales, s.Ref, s.Key,
					fmt.Sprintf("ยอดรายการรวม %.2f ไม่ตรงกับยอดบิล %.2f", float64(got)/100, float64(s.Subtotal-s.Discount)/100)))
			}
		}
	}
	if mismatch > 20 {
		out = append(out, canon.Issue{Level: canon.Warning, Entity: canon.Sales, Reason: fmt.Sprintf("และบิลที่ยอดไม่ตรงอีก %d บิล", mismatch-20)})
	}
	return out
}

// limits rejects rows the shop's tables would refuse. One such row would
// otherwise stop its whole entity when the import is applied.
func limits(d *canon.Dataset, out *[]canon.Issue) {
	long := func(s string, n int) bool { return utf8.RuneCountInString(s) > n }
	reject := func(entity string, ref canon.Ref, key, reason string) bool {
		*out = append(*out, issue(canon.Error, entity, ref, key, reason))
		return true
	}
	d.Groups = slices.DeleteFunc(d.Groups, func(g canon.ModifierGroup) bool {
		switch {
		case long(g.Name, 60):
			return reject(canon.Modifiers, g.Ref, g.Key, "ชื่อกลุ่มตัวเลือกยาวเกิน 60 ตัวอักษร")
		case g.Min > 10 || g.Max > 20:
			return reject(canon.Modifiers, g.Ref, g.Key, "เลือกอย่างน้อยได้ไม่เกิน 10 และสูงสุดไม่เกิน 20")
		}
		return false
	})
	d.Options = slices.DeleteFunc(d.Options, func(o canon.ModifierOption) bool {
		switch {
		case long(o.Name, 60):
			return reject(canon.Modifiers, o.Ref, o.Key, "ชื่อตัวเลือกยาวเกิน 60 ตัวอักษร")
		case o.Delta < 0 || o.Delta > 100_000_00:
			return reject(canon.Modifiers, o.Ref, o.Key, "ราคาเพิ่มต้องอยู่ระหว่าง 0 ถึง 100,000 บาท")
		}
		return false
	})
	d.Members = slices.DeleteFunc(d.Members, func(m canon.Member) bool {
		return long(m.Name, 100) && reject(canon.Members, m.Ref, m.Key, "ชื่อยาวเกิน 100 ตัวอักษร")
	})
}

func dedupe[T any](xs []T, key func(T) (string, canon.Ref), entity string, out *[]canon.Issue, reason string) []T {
	seen := map[string]bool{}
	return slices.DeleteFunc(xs, func(x T) bool {
		k, ref := key(x)
		if seen[k] {
			*out = append(*out, issue(canon.Error, entity, ref, k, reason))
			return true
		}
		seen[k] = true
		return false
	})
}

func set[T any](xs []T, key func(T) string) map[string]bool {
	m := make(map[string]bool, len(xs))
	for _, x := range xs {
		m[key(x)] = true
	}
	return m
}

func abs(v int64) int64 {
	if v < 0 {
		return -v
	}
	return v
}

// SortIssues orders issues by file, row, then text, for stable reports.
func SortIssues(is []canon.Issue) {
	slices.SortStableFunc(is, func(a, b canon.Issue) int {
		return cmp.Or(cmp.Compare(a.File, b.File), cmp.Compare(a.Row, b.Row), cmp.Compare(a.Entity, b.Entity), cmp.Compare(a.Reason, b.Reason), cmp.Compare(a.Key, b.Key))
	})
}
