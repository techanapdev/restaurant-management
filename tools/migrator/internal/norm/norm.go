// Package norm cleans source values before they are checked: Thai digits,
// money with ฿ and thousands separators, Thai phone numbers, and text encodings
// that Thai Excel installs like to save CSVs in.
package norm

import (
	"bytes"
	"errors"
	"fmt"
	"io"
	"strconv"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"golang.org/x/text/encoding/charmap"
	"golang.org/x/text/transform"
)

var thaiDigits = strings.NewReplacer("๐", "0", "๑", "1", "๒", "2", "๓", "3", "๔", "4", "๕", "5", "๖", "6", "๗", "7", "๘", "8", "๙", "9")

// Text trims a cell, folds inner runs of whitespace and drops control characters.
func Text(s string) string {
	s = strings.Map(func(r rune) rune {
		if r == '\u00a0' || r == '\t' || r == '\n' || r == '\r' {
			return ' '
		}
		if unicode.IsControl(r) || r == '\ufeff' || r == '\u200b' {
			return -1
		}
		return r
	}, s)
	return strings.Join(strings.Fields(s), " ")
}

// Digits turns Thai digits into ASCII ones.
func Digits(s string) string { return thaiDigits.Replace(s) }

var ErrMoney = errors.New("ราคาไม่ใช่ตัวเลข")

// Satang parses an amount in baht ("1,250", "฿85.50", "๘๕", "85 บาท") into satang.
// More than two decimals is an error rather than a silent rounding.
func Satang(s string) (int64, error) {
	s = Digits(Text(s))
	s = strings.NewReplacer("฿", "", ",", "", "บาท", "", "THB", "", " ", "").Replace(s)
	if s == "" {
		return 0, ErrMoney
	}
	neg := false
	if strings.HasPrefix(s, "-") {
		neg, s = true, s[1:]
	} else if strings.HasPrefix(s, "(") && strings.HasSuffix(s, ")") { // accounting negative
		neg, s = true, s[1:len(s)-1]
	}
	whole, frac, hasFrac := strings.Cut(s, ".")
	if whole == "" {
		whole = "0"
	}
	if hasFrac && (len(frac) == 0 || len(frac) > 2) {
		return 0, ErrMoney
	}
	for len(frac) < 2 {
		frac += "0"
	}
	w, err := strconv.ParseInt(whole, 10, 64)
	if err != nil || w > 100_000_000 {
		return 0, ErrMoney
	}
	f, err := strconv.ParseInt(frac, 10, 64)
	if err != nil {
		return 0, ErrMoney
	}
	v := w*100 + f
	if neg {
		v = -v
	}
	return v, nil
}

// Int parses a whole number, allowing Thai digits and thousands separators.
func Int(s string) (int, error) {
	s = strings.ReplaceAll(Digits(Text(s)), ",", "")
	if s == "" {
		return 0, errors.New("ว่าง")
	}
	if f, err := strconv.ParseFloat(s, 64); err == nil && f == float64(int(f)) && strings.Contains(s, ".") {
		return int(f), nil // "50.00" from Excel
	}
	return strconv.Atoi(s)
}

// Milli parses a quantity into thousandths ("1", "0.25", "1.5").
func Milli(s string) (int64, error) {
	s = strings.ReplaceAll(Digits(Text(s)), ",", "")
	whole, frac, _ := strings.Cut(s, ".")
	if whole == "" && frac == "" {
		return 0, errors.New("ว่าง")
	}
	if len(frac) > 3 {
		frac = frac[:3]
	}
	for len(frac) < 3 {
		frac += "0"
	}
	if whole == "" {
		whole = "0"
	}
	w, err := strconv.ParseInt(whole, 10, 64)
	if err != nil {
		return 0, err
	}
	f, err := strconv.ParseInt(frac, 10, 64)
	if err != nil {
		return 0, err
	}
	if w < 0 {
		return w*1000 - f, nil
	}
	return w*1000 + f, nil
}

var ErrPhone = errors.New("เบอร์โทรไม่ถูกต้อง")

// Phone normalises a Thai mobile or landline to +66XXXXXXXX(X).
func Phone(s string) (string, error) {
	s = Digits(Text(s))
	var b strings.Builder
	for _, r := range s {
		if r >= '0' && r <= '9' {
			b.WriteRune(r)
		}
	}
	d := b.String()
	switch {
	case strings.HasPrefix(d, "66") && (len(d) == 11 || len(d) == 10):
		d = d[2:]
	case strings.HasPrefix(d, "0") && (len(d) == 10 || len(d) == 9):
		d = d[1:]
	default:
		return "", ErrPhone
	}
	// Mobiles start 6, 8 or 9 and have 9 digits; landlines 8 digits.
	if (len(d) == 9 && strings.ContainsRune("689", rune(d[0]))) || (len(d) == 8 && d[0] != '0') {
		return "+66" + d, nil
	}
	return "", ErrPhone
}

// Bool reads yes/no in the forms shops type.
func Bool(s string, def bool) bool {
	switch strings.ToLower(Text(s)) {
	case "y", "yes", "true", "1", "ใช่", "มี", "ขาย", "เปิด":
		return true
	case "n", "no", "false", "0", "ไม่", "ไม่ใช่", "ไม่มี", "ไม่ขาย", "ปิด":
		return false
	}
	return def
}

var bangkok = time.FixedZone("Asia/Bangkok", 7*3600)

// Time parses a local Thai time in common export layouts and returns UTC.
// Buddhist-era years (> 2400) are converted.
func Time(s string) (time.Time, error) {
	s = Digits(Text(s))
	for _, layout := range []string{
		"2006-01-02 15:04:05", "2006-01-02 15:04", "2006-01-02T15:04:05Z07:00", "2006-01-02",
		"02/01/2006 15:04:05", "02/01/2006 15:04", "02/01/2006",
	} {
		t, err := time.ParseInLocation(layout, s, bangkok)
		if err != nil {
			continue
		}
		if t.Year() > 2400 {
			t = t.AddDate(-543, 0, 0)
		}
		return t.UTC(), nil
	}
	return time.Time{}, fmt.Errorf("อ่านวันเวลา %q ไม่ได้", s)
}

// Decode returns r as UTF-8: it drops a UTF-8 BOM, and reads the file as
// TIS-620 (Windows-874) when it is not valid UTF-8, as Thai Excel saves CSV.
// It peeks at up to 64 KiB to decide, then streams the rest.
func Decode(r io.Reader) (io.Reader, string, error) {
	head := make([]byte, 64<<10)
	n, err := io.ReadFull(r, head)
	if err != nil && !errors.Is(err, io.ErrUnexpectedEOF) && !errors.Is(err, io.EOF) {
		return nil, "", err
	}
	head = head[:n]
	rest := io.MultiReader(bytes.NewReader(head), r)
	if bytes.HasPrefix(head, []byte{0xEF, 0xBB, 0xBF}) {
		return io.MultiReader(bytes.NewReader(head[3:]), r), "utf-8-bom", nil
	}
	if utf8.Valid(trimPartialRune(head)) {
		return rest, "utf-8", nil
	}
	return transform.NewReader(rest, charmap.Windows874.NewDecoder()), "tis-620", nil
}

// A 64 KiB window can end in the middle of a UTF-8 sequence.
func trimPartialRune(b []byte) []byte {
	for i := 0; i < utf8.UTFMax && len(b) > 0; i++ {
		if r, _ := utf8.DecodeLastRune(b); r != utf8.RuneError {
			return b
		}
		b = b[:len(b)-1]
	}
	return b
}

// CellSafe stops a value from running as a formula when a report is opened in
// Excel or Sheets (CSV/formula injection).
func CellSafe(s string) string {
	if s != "" && strings.ContainsRune("=+-@\t\r", rune(s[0])) {
		return "'" + s
	}
	return s
}
