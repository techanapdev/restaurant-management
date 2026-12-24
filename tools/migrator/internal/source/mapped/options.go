package mapped

import (
	"cmp"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"slices"
	"strings"

	"github.com/techanapdev/restaurant-management/tools/migrator/internal/canon"
	"github.com/techanapdev/restaurant-management/tools/migrator/internal/norm"
	"github.com/techanapdev/restaurant-management/tools/migrator/internal/source"
)

const maxPick = 20 // most choices a group may allow

// options reads what a shop types next to a dish:
//
//	ความเผ็ด*: ไม่เผ็ด, เผ็ดน้อย, เผ็ดมาก; ท็อปปิ้ง: ไข่ดาว +10, ไข่เจียว +15
//
// Groups are split by ";" or a new line. "*" means the customer must pick one;
// otherwise any number may be picked. A list without a name is "เพิ่มเติม".
// Dishes with the very same group share it: its key comes from its content.
func options(cell string, ref canon.Ref, item string) ([]source.Part, error) {
	var parts []source.Part
	used := map[string]bool{}
	for _, text := range strings.FieldsFunc(cell, func(r rune) bool { return r == ';' || r == '\n' }) {
		if norm.Text(text) == "" {
			continue
		}
		name, list, named := strings.Cut(strings.ReplaceAll(text, "：", ":"), ":")
		if !named {
			name, list = "เพิ่มเติม", text
		}
		name, must := strings.CutSuffix(norm.Text(name), "*")
		if name = norm.Text(name); name == "" {
			return nil, fmt.Errorf("กลุ่มตัวเลือกไม่มีชื่อ")
		}
		if used[name] {
			return nil, fmt.Errorf("มีกลุ่ม %s ซ้ำ", name)
		}
		used[name] = true

		var opts []canon.ModifierOption
		id := fmt.Sprint(name, "\x00", must)
		for _, o := range strings.Split(list, ",") {
			o = norm.Text(o)
			if o == "" {
				continue
			}
			var delta int64
			if at := strings.LastIndex(o, "+"); at >= 0 {
				d, err := norm.Satang(o[at+1:])
				if err != nil {
					return nil, fmt.Errorf("ราคาเพิ่มของ %s ไม่ใช่ตัวเลข", o)
				}
				o, delta = norm.Text(o[:at]), d
			}
			if o == "" {
				return nil, fmt.Errorf("มีราคาเพิ่มที่ไม่มีชื่อตัวเลือกในกลุ่ม %s", name)
			}
			if slices.ContainsFunc(opts, func(x canon.ModifierOption) bool { return x.Name == o }) {
				return nil, fmt.Errorf("มีตัวเลือก %s ซ้ำในกลุ่ม %s", o, name)
			}
			opts = append(opts, canon.ModifierOption{Ref: ref, Name: o, Delta: delta, Sort: len(opts) + 1})
			id += fmt.Sprint("\x00", o, "\x00", delta)
		}
		if len(opts) == 0 {
			return nil, fmt.Errorf("กลุ่ม %s ไม่มีตัวเลือก", name)
		}
		h := sha256.Sum256([]byte(id))
		g := canon.ModifierGroup{Ref: ref, Key: "mod:" + name + "#" + hex.EncodeToString(h[:4]), Name: name,
			Max: min(len(opts), maxPick), Sort: ref.Row}
		if must {
			g.Min, g.Max = 1, 1
		}
		parts = append(parts, g, canon.ItemModifier{ItemKey: item, GroupKey: g.Key, Sort: len(used)})
		for _, o := range opts {
			o.GroupKey, o.Key = g.Key, g.Key+"/"+o.Name
			parts = append(parts, o)
		}
	}
	return parts, nil
}

// first keeps the first of every key, in file order: a group shared by many
// dishes is written next to each of them.
func first[T any](xs []T, id func(T) (string, canon.Ref)) []T {
	slices.SortStableFunc(xs, func(a, b T) int {
		_, ra := id(a)
		_, rb := id(b)
		return cmp.Or(cmp.Compare(ra.File, rb.File), cmp.Compare(ra.Row, rb.Row))
	})
	seen := map[string]bool{}
	return slices.DeleteFunc(xs, func(x T) bool {
		k, _ := id(x)
		dup := seen[k]
		seen[k] = true
		return dup
	})
}
