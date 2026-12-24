package mapped

import (
	"context"
	"errors"
	"path/filepath"
	"slices"
	"strings"

	"github.com/xuri/excelize/v2"

	"github.com/techanapdev/restaurant-management/tools/migrator/internal/mapping"
	"github.com/techanapdev/restaurant-management/tools/migrator/internal/norm"
	"github.com/techanapdev/restaurant-management/tools/migrator/internal/source"
)

const (
	maxSheets  = 20
	headerScan = 10 // the header is among the first rows: exports often start with a title
	sampleRows = 3
	sampleLen  = 60
)

// Found is one sheet as we see it, with our guess of what it holds.
type Found struct {
	mapping.Sheet
	Headers []string   `json:"headers"`
	Samples [][]string `json:"samples"`
}

// Words that name a column, most telling first. Matched against the lower-cased
// header: an exact match wins over a header that only contains the word.
var words = map[string]map[string][]string{
	"items": {
		"name":        {"ชื่อเมนู", "ชื่อสินค้า", "ชื่ออาหาร", "รายการ", "item name", "product name", "menu", "name", "item", "ชื่อ", "เมนู"},
		"price":       {"ราคาขาย", "ราคา", "default price", "price", "บาท"},
		"category":    {"หมวดหมู่", "หมวด", "ประเภท", "category", "group", "กลุ่ม"},
		"key":         {"รหัสเมนู", "รหัสสินค้า", "item code", "product code", "handle", "code", "id", "รหัส"},
		"sku":         {"sku", "barcode", "บาร์โค้ด"},
		"description": {"คำอธิบาย", "รายละเอียด", "description"},
		"options":     {"ตัวเลือก", "ตัวเลือกเสริม", "options", "modifiers"},
		"available":   {"ขายอยู่", "สถานะ", "available", "active"},
	},
	"members": {
		"phone":      {"เบอร์โทรศัพท์", "เบอร์โทร", "เบอร์มือถือ", "เบอร์", "โทรศัพท์", "phone number", "mobile", "phone", "tel"},
		"name":       {"ชื่อลูกค้า", "ชื่อสมาชิก", "ชื่อ-นามสกุล", "customer name", "full name", "name", "ชื่อ"},
		"points":     {"แต้มคงเหลือ", "คะแนนคงเหลือ", "แต้ม", "คะแนน", "points balance", "points", "point"},
		"key":        {"รหัสสมาชิก", "รหัสลูกค้า", "customer code", "member id", "member code", "code", "id", "รหัส"},
		"consent_at": {"วันที่ยินยอม", "consent"},
	},
	"tables": {
		"label":  {"ชื่อโต๊ะ", "หมายเลขโต๊ะ", "เลขโต๊ะ", "table name", "table number", "table", "โต๊ะ"},
		"branch": {"สาขา", "branch", "store"},
		"zone":   {"โซน", "zone", "area", "ชั้น"},
		"seats":  {"จำนวนที่นั่ง", "ที่นั่ง", "seats", "capacity", "pax"},
		"key":    {"รหัสโต๊ะ", "table id"},
	},
}

// Inspect lists the sheets of the given files (names inside dir) with their
// headers, a few sample rows and a guess of what each column is.
func Inspect(ctx context.Context, dir string, names []string) ([]Found, error) {
	var out []Found
	for _, name := range names {
		path := filepath.Join(dir, filepath.Base(name))
		sheets := []string{""}
		if strings.EqualFold(filepath.Ext(name), ".xlsx") {
			wb, err := excelize.OpenFile(path, excelize.Options{UnzipSizeLimit: source.WebUnzipped})
			if err != nil {
				return nil, &source.UserError{Message: "เปิดไฟล์ Excel ไม่ได้ (ไฟล์เสียหรือใส่รหัสผ่าน)"}
			}
			sheets = wb.GetSheetList()
			_ = wb.Close()
		}
		for _, sheet := range sheets {
			if len(out) == maxSheets {
				return out, nil
			}
			rows, err := head(ctx, source.File{Path: path, Sheet: sheet, ByIndex: true})
			if err != nil {
				return nil, err
			}
			if f, ok := look(rows); ok {
				f.File, f.Sheet.Sheet = filepath.Base(name), sheet
				out = append(out, f)
			}
		}
	}
	if len(out) == 0 {
		return nil, &source.UserError{Message: "ไม่พบตารางข้อมูลในไฟล์"}
	}
	return out, nil
}

// head reads the first rows only, through the same reader as the import.
func head(ctx context.Context, f source.File) ([][]string, error) {
	ctx, stop := context.WithCancel(ctx)
	defer stop()
	rows := make(chan []string)
	done := make(chan error, 1)
	go func() {
		err := source.Peek(ctx, f, rows)
		close(rows)
		done <- err
	}()
	var out [][]string
	for r := range rows {
		out = append(out, r)
		if len(out) == headerScan+sampleRows {
			stop()
			break
		}
	}
	for range rows { // let the reader finish
	}
	if err := <-done; err != nil && !errors.Is(err, context.Canceled) {
		return nil, err
	}
	return out, nil
}

// look finds the header row (the first with a column we know, else the first
// with two filled cells) and guesses the kind with the most known columns.
func look(rows [][]string) (Found, bool) {
	at, best, first := -1, Found{}, -1
	for i, r := range rows[:min(len(rows), headerScan)] {
		filled := 0
		for _, c := range r {
			if norm.Text(c) != "" {
				filled++
			}
		}
		if filled < 2 && !(filled == 1 && len(rows) == 1) {
			continue
		}
		if first < 0 {
			first = i
		}
		kind, cols := guess(r)
		if kind != "" && len(cols) > len(best.Columns) {
			at, best.Kind, best.Columns = i, kind, cols
		}
	}
	if at < 0 {
		at = first
	}
	if at < 0 {
		return best, false
	}
	if best.Columns == nil {
		best.Columns = map[string]int{}
	}
	best.HeaderRow = at + 1
	for _, c := range rows[at] {
		best.Headers = append(best.Headers, clip(c))
	}
	best.Samples = [][]string{}
	for _, r := range rows[at+1:] {
		if len(best.Samples) == sampleRows {
			break
		}
		row := make([]string, len(best.Headers))
		for i := range row {
			if i < len(r) {
				row[i] = clip(r[i])
			}
		}
		best.Samples = append(best.Samples, row)
	}
	return best, true
}

func guess(header []string) (string, map[string]int) {
	bestKind, best := "", map[string]int{}
	for _, kind := range []string{"items", "members", "tables"} {
		cols := columns(kind, header)
		ok := !slices.ContainsFunc(Required[kind], func(f string) bool { _, has := cols[f]; return !has })
		if ok && len(cols) > len(best) {
			bestKind, best = kind, cols
		}
	}
	return bestKind, best
}

func columns(kind string, header []string) map[string]int {
	out := map[string]int{}
	used := map[int]bool{}
	match := func(field string, same func(head, word string) bool) {
		if _, done := out[field]; done {
			return
		}
		for _, w := range words[kind][field] {
			for i, h := range header {
				if h = strings.ToLower(norm.Text(h)); h != "" && !used[i] && same(h, w) {
					out[field], used[i] = i, true
					return
				}
			}
		}
	}
	for _, f := range Fields[kind] {
		match(f, func(h, w string) bool { return h == w })
	}
	for _, f := range Fields[kind] {
		// Short words ("id") would match inside others, so they only match whole.
		match(f, func(h, w string) bool { return len(w) > 3 && strings.Contains(h, w) })
	}
	return out
}

func clip(s string) string {
	r := []rune(norm.Text(s))
	if len(r) > sampleLen {
		return string(r[:sampleLen]) + "…"
	}
	return string(r)
}
