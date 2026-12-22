// Package canon is the canonical format every source adapter produces. The rest
// of the pipeline (checks, staging, apply) never looks at a source system.
//
// Money is satang (int64). Times are UTC. Every record keeps where it came from
// (file and row) so reports point back at the source row.
package canon

import "time"

// Entity names match migration.apply_run and the order it must apply them in.
const (
	Categories = "categories"
	Modifiers  = "modifiers"
	Items      = "items"
	Tables     = "tables"
	Members    = "members"
	Sales      = "sales"
)

// Order is the order entities are applied in: later ones refer to earlier ones.
var Order = []string{Categories, Modifiers, Items, Tables, Members, Sales}

// Ref is the source position of a record.
type Ref struct {
	File string `json:"file"`
	Row  int    `json:"row"`
}

type Category struct {
	Ref
	Key  string `json:"key"`
	Name string `json:"name"`
	Sort int    `json:"sort"`
}

type ModifierGroup struct {
	Ref
	Key  string `json:"key"`
	Name string `json:"name"`
	Min  int    `json:"min"`
	Max  int    `json:"max"`
	Sort int    `json:"sort"`
}

type ModifierOption struct {
	Ref
	Key      string `json:"key"`
	GroupKey string `json:"group_key"`
	Name     string `json:"name"`
	Delta    int64  `json:"delta"`
	Sort     int    `json:"sort"`
}

type Item struct {
	Ref
	Key         string `json:"key"`
	CategoryKey string `json:"category_key,omitempty"`
	Name        string `json:"name"`
	Description string `json:"description,omitempty"`
	SKU         string `json:"sku,omitempty"`
	Price       int64  `json:"price"`
	Available   bool   `json:"available"`
	Sort        int    `json:"sort"`
}

// BranchPrice overrides an item's price or availability at one branch.
// Branch is our branch code (after mapping).
type BranchPrice struct {
	Ref
	ItemKey   string `json:"item_key"`
	Branch    string `json:"branch"`
	Price     *int64 `json:"price,omitempty"`
	Available *bool  `json:"available,omitempty"`
}

type ItemModifier struct {
	ItemKey  string `json:"item_key"`
	GroupKey string `json:"group_key"`
	Sort     int    `json:"sort"`
}

type Table struct {
	Ref
	Key    string `json:"key"`
	Branch string `json:"branch"`
	Label  string `json:"label"`
	Zone   string `json:"zone,omitempty"`
	Seats  int    `json:"seats"`
}

// Member is a loyalty member. Phone is E.164 (+66…). ConsentAt is set only when
// the source shows dated marketing consent (PDPA); otherwise there is none.
type Member struct {
	Ref
	Key       string     `json:"key"`
	Name      string     `json:"name,omitempty"`
	Phone     string     `json:"phone"`
	Points    int        `json:"points"`
	ConsentAt *time.Time `json:"consent_at,omitempty"`
}

type Sale struct {
	Ref
	Key      string    `json:"key"`
	Branch   string    `json:"branch"`
	BillNo   string    `json:"bill_no"`
	SoldAt   time.Time `json:"sold_at"`
	Subtotal int64     `json:"subtotal"`
	Discount int64     `json:"discount"`
	Service  int64     `json:"service_charge"`
	VAT      int64     `json:"vat"`
	Total    int64     `json:"total"`
	Payment  string    `json:"payment"` // cash, promptpay, card, transfer, other
	Status   string    `json:"status"`  // paid, refunded
}

type SaleLine struct {
	SaleKey   string `json:"sale_key"`
	LineNo    int    `json:"line_no"`
	ItemKey   string `json:"item_key,omitempty"` // empty when the dish is not in the imported menu
	Name      string `json:"name"`
	QtyMilli  int64  `json:"qty_milli"` // quantity × 1000 (sold-by-weight items)
	UnitPrice int64  `json:"unit_price"`
	Amount    int64  `json:"amount"`
}

// Dataset is everything one run imports, after collection and checks.
type Dataset struct {
	Categories    []Category       `json:"categories"`
	Groups        []ModifierGroup  `json:"modifier_groups"`
	Options       []ModifierOption `json:"modifier_options"`
	Items         []Item           `json:"items"`
	Prices        []BranchPrice    `json:"branch_prices"`
	ItemModifiers []ItemModifier   `json:"item_modifiers"`
	Tables        []Table          `json:"tables"`
	Members       []Member         `json:"members"`
	Sales         []Sale           `json:"sales"`
	Lines         []SaleLine       `json:"sale_lines"`
}

// Rows is how many staging rows an entity has (what mark_staged records).
func (d *Dataset) Rows(entity string) int {
	switch entity {
	case Categories:
		return len(d.Categories)
	case Modifiers:
		return len(d.Groups) + len(d.Options)
	case Items:
		return len(d.Items) + len(d.Prices) + len(d.ItemModifiers)
	case Tables:
		return len(d.Tables)
	case Members:
		return len(d.Members)
	case Sales:
		return len(d.Sales) + len(d.Lines)
	}
	return 0
}

// Level of a problem found in the source.
type Level string

const (
	Error   Level = "error"   // the row is not imported
	Warning Level = "warning" // imported, but someone should look
)

// Issue is one problem, pointing at its source row. Reason is Thai: the shop
// and the setup team read it.
type Issue struct {
	Level  Level  `json:"level"`
	Entity string `json:"entity"`
	File   string `json:"file"`
	Row    int    `json:"row"`
	Key    string `json:"key,omitempty"`
	Reason string `json:"reason"`
}
