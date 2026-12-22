// Package mapping holds the choices a person makes for a run (mapping.yaml):
// which of our branches each source store is, what each payment type means,
// and modifier options a source export leaves out.
package mapping

import (
	"bytes"
	"errors"
	"fmt"
	"os"
	"slices"
	"strings"

	"gopkg.in/yaml.v3"
)

// Skip as a branch code means "do not import this store" (e.g. a closed branch).
const Skip = "-"

var Payments = []string{"cash", "promptpay", "card", "transfer", "other"}

type Option struct {
	Name  string `yaml:"name"`
	Price string `yaml:"price"` // baht, e.g. "10" or "12.50"
}

type Modifier struct {
	Min     int      `yaml:"min"`
	Max     int      `yaml:"max"`
	Options []Option `yaml:"options"`
}

type Mapping struct {
	// Source store name -> our branch code, or "-" to skip it.
	Branches map[string]string `yaml:"branches"`
	// Source payment type -> cash | promptpay | card | transfer | other.
	Payments map[string]string `yaml:"payments"`
	// Modifier set name -> its options, when the export only names the set.
	Modifiers map[string]Modifier `yaml:"modifiers"`
}

func Empty() *Mapping {
	return &Mapping{Branches: map[string]string{}, Payments: map[string]string{}, Modifiers: map[string]Modifier{}}
}

// Load reads mapping.yaml; a missing file is an empty mapping.
func Load(path string) (*Mapping, error) {
	m := Empty()
	if path == "" {
		return m, nil
	}
	b, err := os.ReadFile(path)
	if errors.Is(err, os.ErrNotExist) {
		return m, nil
	}
	if err != nil {
		return nil, err
	}
	if err := yaml.Unmarshal(b, m); err != nil {
		return nil, fmt.Errorf("mapping %s: %w", path, err)
	}
	if m.Branches == nil {
		m.Branches = map[string]string{}
	}
	if m.Payments == nil {
		m.Payments = map[string]string{}
	}
	if m.Modifiers == nil {
		m.Modifiers = map[string]Modifier{}
	}
	for k, v := range m.Payments {
		if !slices.Contains(Payments, v) {
			return nil, fmt.Errorf("mapping: payment %q -> %q is not one of %s", k, v, strings.Join(Payments, ", "))
		}
	}
	return m, nil
}

// GuessPayment maps common payment type names; "" when unsure.
func GuessPayment(s string) string {
	l := strings.ToLower(s)
	switch {
	case strings.Contains(l, "cash") || strings.Contains(s, "เงินสด"):
		return "cash"
	case strings.Contains(l, "promptpay") || strings.Contains(l, "qr") || strings.Contains(s, "พร้อมเพย์"):
		return "promptpay"
	case strings.Contains(l, "card") || strings.Contains(l, "visa") || strings.Contains(l, "master") || strings.Contains(s, "บัตร"):
		return "card"
	case strings.Contains(l, "transfer") || strings.Contains(s, "โอน"):
		return "transfer"
	}
	return ""
}

// Missing is what a run needs a person to fill in.
type Missing struct {
	Branches  []string
	Payments  []string
	Modifiers []string
}

func (m Missing) Empty() bool { return len(m.Branches)+len(m.Payments)+len(m.Modifiers) == 0 }

// WithSuggestions returns a copy of m with every missing value added: payments
// guessed where possible, branches and modifiers left blank for a person.
func (m *Mapping) WithSuggestions(miss Missing) *Mapping {
	out := Empty()
	for k, v := range m.Branches {
		out.Branches[k] = v
	}
	for k, v := range m.Payments {
		out.Payments[k] = v
	}
	for k, v := range m.Modifiers {
		out.Modifiers[k] = v
	}
	for _, b := range miss.Branches {
		out.Branches[b] = ""
	}
	for _, p := range miss.Payments {
		out.Payments[p] = GuessPayment(p)
	}
	for _, name := range miss.Modifiers {
		out.Modifiers[name] = Modifier{Min: 0, Max: 1, Options: []Option{{Name: "", Price: "0"}}}
	}
	return out
}

// Write saves the mapping with a header explaining each section.
func (m *Mapping) Write(path string) error {
	var buf bytes.Buffer
	buf.WriteString("# mapping.yaml: choices for this import. Fill blanks, then run plan again.\n")
	buf.WriteString("# branches: store name in the export -> our branch code (\"-\" skips the store)\n")
	buf.WriteString("# payments: payment type -> cash | promptpay | card | transfer | other\n")
	buf.WriteString("# modifiers: options for modifier sets the export only names\n")
	enc := yaml.NewEncoder(&buf)
	enc.SetIndent(2)
	if err := enc.Encode(sorted(m)); err != nil {
		return err
	}
	return os.WriteFile(path, buf.Bytes(), 0o600)
}

func sorted(m *Mapping) *yaml.Node {
	var n yaml.Node
	_ = n.Encode(m) // yaml.v3 sorts map keys when encoding
	return &n
}
