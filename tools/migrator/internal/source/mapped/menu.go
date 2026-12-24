package mapped

import (
	"errors"

	"github.com/xuri/excelize/v2"
)

// MenuHeader is the first row of the one-page menu a shop fills in itself.
// Inspect recognises every column, so nobody has to match them.
var MenuHeader = []string{"หมวด", "ชื่อเมนู", "ราคา", "ตัวเลือก", "คำอธิบาย", "ขายอยู่ (Y/N)"}

// One column on purpose: Inspect skips a sheet without a table.
var menuHelp = []string{
	"วิธีกรอก",
	"กรอกในชีต \"เมนู\" หนึ่งแถวต่อหนึ่งเมนู ที่ต้องมีคือชื่อเมนูกับราคา ช่องอื่นเว้นว่างได้",
	"ราคาเป็นบาท ใส่เฉพาะตัวเลข เช่น 65 หรือ 59.50",
	"ตัวเลือก: พิมพ์ชื่อกลุ่ม ตามด้วย : แล้วคั่นแต่ละตัวเลือกด้วย , ถ้ามีหลายกลุ่มคั่นด้วย ;",
	"ใส่ * หลังชื่อกลุ่มถ้าลูกค้าต้องเลือกหนึ่งอย่าง ไม่ใส่ * คือเลือกกี่อย่างก็ได้หรือไม่เลือกก็ได้",
	"ใส่ + และจำนวนเงินหลังตัวเลือกที่คิดเงินเพิ่ม",
	"ตัวอย่าง   ความเผ็ด*: ไม่เผ็ด, เผ็ดน้อย, เผ็ดมาก; ท็อปปิ้ง: ไข่ดาว +10, ไข่เจียว +15",
	"ขายอยู่: ใส่ N ถ้าเลิกขายหรือหยุดขายชั่วคราว เว้นว่างคือขายอยู่",
	"อย่าใส่ชื่อหรือเบอร์โทรลูกค้าในไฟล์นี้",
}

// WriteMenu writes the empty one-page menu.
func WriteMenu(path string) error {
	wb := excelize.NewFile()
	defer wb.Close()
	head, err := wb.NewStyle(&excelize.Style{Font: &excelize.Font{Bold: true}})
	if err != nil {
		return err
	}
	wrap, err := wb.NewStyle(&excelize.Style{Alignment: &excelize.Alignment{WrapText: true, Vertical: "top"}})
	if err != nil {
		return err
	}
	const menu, help = "เมนู", "วิธีกรอก"
	if err := wb.SetSheetName("Sheet1", menu); err != nil {
		return err
	}
	if _, err := wb.NewSheet(help); err != nil {
		return err
	}
	rows := make([][]string, len(menuHelp))
	for i, s := range menuHelp {
		rows[i] = []string{s}
	}
	return errors.Join(
		wb.SetSheetRow(menu, "A1", &MenuHeader),
		wb.SetColWidth(menu, "A", "A", 18), wb.SetColWidth(menu, "B", "B", 30), wb.SetColWidth(menu, "C", "C", 10),
		wb.SetColWidth(menu, "D", "D", 60), wb.SetColWidth(menu, "E", "E", 36), wb.SetColWidth(menu, "F", "F", 14),
		wb.SetColStyle(menu, "D", wrap),
		wb.SetCellStyle(menu, "A1", "F1", head),
		wb.SetPanes(menu, &excelize.Panes{Freeze: true, YSplit: 1, TopLeftCell: "A2", ActivePane: "bottomLeft"}),
		func() error {
			for i := range rows {
				cell, _ := excelize.CoordinatesToCellName(1, i+1)
				if err := wb.SetSheetRow(help, cell, &rows[i]); err != nil {
					return err
				}
			}
			return nil
		}(),
		wb.SetColWidth(help, "A", "A", 110), wb.SetColStyle(help, "A", wrap), wb.SetCellStyle(help, "A1", "A1", head),
		wb.SaveAs(path),
	)
}
