package norm

import (
	"bytes"
	"io"
	"testing"

	"golang.org/x/text/encoding/charmap"
)

func TestSatang(t *testing.T) {
	ok := map[string]int64{
		"85": 8500, "85.5": 8550, "85.50": 8550, "฿1,250.00": 125000, "๘๕": 8500, " 45 บาท ": 4500,
		"0": 0, "-20": -2000, "(15.00)": -1500, ".5": 50,
	}
	for in, want := range ok {
		got, err := Satang(in)
		if err != nil || got != want {
			t.Errorf("Satang(%q) = %d, %v; want %d", in, got, err, want)
		}
	}
	for _, in := range []string{"", "abc", "1.234", "12a", "1.", "999999999999"} {
		if _, err := Satang(in); err == nil {
			t.Errorf("Satang(%q) should fail", in)
		}
	}
}

func TestPhone(t *testing.T) {
	ok := map[string]string{
		"081-234-5678": "+66812345678", "0812345678": "+66812345678", "+66 81 234 5678": "+66812345678",
		"๐๘๑๒๓๔๕๖๗๘": "+66812345678", "02-123-4567": "+6621234567", "66812345678": "+66812345678",
	}
	for in, want := range ok {
		if got, err := Phone(in); err != nil || got != want {
			t.Errorf("Phone(%q) = %q, %v; want %q", in, got, err, want)
		}
	}
	for _, in := range []string{"12345", "", "0012345678", "081234567890"} {
		if _, err := Phone(in); err == nil {
			t.Errorf("Phone(%q) should fail", in)
		}
	}
}

func TestTime(t *testing.T) {
	got, err := Time("2569-10-01 12:00")
	if err != nil || got.Format("2006-01-02T15:04Z07:00") != "2026-10-01T05:00Z" {
		t.Fatalf("Buddhist year and Bangkok time: got %v, %v", got, err)
	}
	if _, err := Time("yesterday"); err == nil {
		t.Fatal("bad time should fail")
	}
}

func TestDecode(t *testing.T) {
	want := "ชื่อ,เบอร์\nสมชาย,0812345678\n"
	tis, _ := charmap.Windows874.NewEncoder().Bytes([]byte(want))
	for name, in := range map[string][]byte{
		"utf-8": []byte(want), "utf-8-bom": append([]byte{0xEF, 0xBB, 0xBF}, want...), "tis-620": tis,
	} {
		r, enc, err := Decode(bytes.NewReader(in))
		if err != nil || enc != name {
			t.Fatalf("%s: detected %q, %v", name, enc, err)
		}
		got, _ := io.ReadAll(r)
		if string(got) != want {
			t.Errorf("%s: got %q", name, got)
		}
	}
}

func TestTextAndCellSafe(t *testing.T) {
	if got := Text("\ufeff  ข้าว\u00a0 ผัด\t"); got != "ข้าว ผัด" {
		t.Errorf("Text = %q", got)
	}
	if CellSafe("=HYPERLINK(\"x\")") != "'=HYPERLINK(\"x\")" || CellSafe("ข้าว") != "ข้าว" {
		t.Error("CellSafe")
	}
}

func FuzzSatang(f *testing.F) {
	for _, s := range []string{"85", "฿1,250.00", "๘๕", "(1)", "-.5"} {
		f.Add(s)
	}
	f.Fuzz(func(t *testing.T, s string) { _, _ = Satang(s) })
}

func FuzzPhone(f *testing.F) {
	f.Add("081-234-5678")
	f.Fuzz(func(t *testing.T, s string) {
		if p, err := Phone(s); err == nil && len(p) < 11 {
			t.Fatalf("short phone %q from %q", p, s)
		}
	})
}
