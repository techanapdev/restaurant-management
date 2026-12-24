package source

import (
	"archive/zip"
	"bytes"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
)

// Limits for files uploaded through the web page, tighter than the CLI's.
const (
	WebFileBytes = 20 << 20
	WebRows      = 200_000
	WebUnzipped  = 150 << 20
	webZipParts  = 2_000
)

// UserError is a problem with the file itself. Its text is shown to the person
// who uploaded it, so it never quotes what the file holds.
type UserError struct{ Message string }

func (e *UserError) Error() string { return e.Message }

func userErr(format string, a ...any) error { return &UserError{fmt.Sprintf(format, a...)} }

// CheckUpload looks at an uploaded file before anything parses it: its size,
// that its content is what the name says, and that a workbook does not unpack
// to more than allowed. The unpacked size is measured, not read from the zip's
// own headers, which a hostile file can set to anything.
func CheckUpload(path string) error {
	st, err := os.Stat(path)
	if err != nil {
		return err
	}
	if st.Size() == 0 {
		return userErr("ไฟล์ว่าง")
	}
	if st.Size() > WebFileBytes {
		return userErr("ไฟล์ใหญ่เกิน %d MB", WebFileBytes>>20)
	}
	if strings.EqualFold(filepath.Ext(path), ".xlsx") {
		return checkWorkbook(path)
	}
	return checkText(path)
}

func checkWorkbook(path string) error {
	z, err := zip.OpenReader(path)
	if err != nil {
		return userErr("ไฟล์นี้ไม่ใช่ Excel (.xlsx) หรือไฟล์เสีย ถ้าเป็น .xls ให้เปิดแล้วบันทึกเป็น .xlsx")
	}
	defer z.Close()
	if len(z.File) > webZipParts {
		return userErr("ไฟล์ Excel นี้มีส่วนประกอบมากผิดปกติ")
	}
	book := false
	left := int64(WebUnzipped)
	for _, f := range z.File {
		name := strings.ToLower(f.Name)
		if name == "xl/workbook.xml" {
			book = true
		}
		if strings.HasSuffix(name, "vbaproject.bin") {
			return userErr("ไฟล์มีมาโคร ให้บันทึกเป็น .xlsx แบบไม่มีมาโคร")
		}
		r, err := f.Open()
		if err != nil {
			return userErr("เปิดไฟล์ Excel ไม่ได้ (ไฟล์เสียหรือใส่รหัสผ่าน)")
		}
		n, err := io.Copy(io.Discard, io.LimitReader(r, left+1))
		r.Close()
		if left -= n; left < 0 {
			return userErr("ไฟล์ Excel นี้ขยายแล้วใหญ่เกินกำหนด")
		}
		if err != nil {
			return userErr("ไฟล์ Excel เสีย อ่านไม่ครบ")
		}
	}
	if !book {
		return userErr("ไฟล์นี้ไม่ใช่ Excel (.xlsx)")
	}
	return nil
}

func checkText(path string) error {
	f, err := os.Open(path)
	if err != nil {
		return err
	}
	defer f.Close()
	head := make([]byte, 64<<10)
	n, err := io.ReadFull(f, head)
	if err != nil && !errors.Is(err, io.ErrUnexpectedEOF) {
		return err
	}
	if bytes.IndexByte(head[:n], 0) >= 0 || bytes.HasPrefix(head, []byte("PK\x03\x04")) || bytes.HasPrefix(head, []byte("%PDF")) {
		return userErr("ไฟล์นี้ไม่ใช่ CSV ให้ส่งออกเป็น CSV (UTF-8) หรือใช้ .xlsx")
	}
	return nil
}
