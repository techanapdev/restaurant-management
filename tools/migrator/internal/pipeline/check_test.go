package pipeline

import (
	"testing"

	"github.com/techanapdev/restaurant-management/tools/migrator/internal/canon"
)

func p(v int64) *int64 { return &v }

func TestCheck(t *testing.T) {
	d := &canon.Dataset{
		Categories: []canon.Category{{Key: "c1", Name: "ข้าว"}, {Key: "c1", Name: "ซ้ำ", Ref: canon.Ref{Row: 9}}},
		Groups:     []canon.ModifierGroup{{Key: "g1", Name: "เผ็ด", Max: 1}},
		Options:    []canon.ModifierOption{{Key: "o1", GroupKey: "g1"}, {Key: "o2", GroupKey: "nope"}},
		Items: []canon.Item{
			{Key: "i1", CategoryKey: "c1", Name: "กะเพรา", Price: 5000},
			{Key: "i2", CategoryKey: "zz", Name: "หลงหมวด", Price: 5000},
			{Key: "i3", CategoryKey: "c1", Name: "กะเพรา", Price: 0},
		},
		Prices: []canon.BranchPrice{
			{ItemKey: "i1", Branch: "B1", Price: p(5500)},
			{ItemKey: "i1", Branch: "B1", Price: p(6000), Ref: canon.Ref{Row: 2}},
			{ItemKey: "i1", Branch: "B2", Price: p(9000), Ref: canon.Ref{Row: 3}},
			{ItemKey: "i2", Branch: "B1", Price: p(1)},
		},
		ItemModifiers: []canon.ItemModifier{{ItemKey: "i1", GroupKey: "g1"}, {ItemKey: "i1", GroupKey: "g1"}, {ItemKey: "i2", GroupKey: "g1"}},
		Members:       []canon.Member{{Key: "m1", Phone: "+66811111111"}, {Key: "m2", Phone: "+66811111111", Ref: canon.Ref{Row: 2}}},
		Sales:         []canon.Sale{{Key: "s1", Subtotal: 10000, Total: 10000}},
		Lines:         []canon.SaleLine{{SaleKey: "s1", LineNo: 1, Amount: 5000}, {SaleKey: "gone", LineNo: 1, Amount: 1}},
	}
	issues := Check(d)

	if len(d.Categories) != 1 || len(d.Options) != 1 || len(d.Items) != 2 || len(d.Members) != 1 || len(d.Lines) != 1 {
		t.Fatalf("kept wrong rows: %d cats, %d options, %d items, %d members, %d lines",
			len(d.Categories), len(d.Options), len(d.Items), len(d.Members), len(d.Lines))
	}
	if len(d.Prices) != 2 || len(d.ItemModifiers) != 1 {
		t.Fatalf("prices %d (want 2: dup and orphan dropped), links %d (want 1)", len(d.Prices), len(d.ItemModifiers))
	}
	count := map[canon.Level]int{}
	for _, is := range issues {
		count[is.Level]++
	}
	// errors: dup category, option without group, item without category, dup price, price and link of the dropped item
	// warnings: zero price, same name in category, >50% branch price, dup phone, bill not adding up
	if count[canon.Error] != 6 || count[canon.Warning] != 5 {
		t.Errorf("got %d errors, %d warnings: %+v", count[canon.Error], count[canon.Warning], issues)
	}
}
