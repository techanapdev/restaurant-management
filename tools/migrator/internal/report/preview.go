package report

import (
	"github.com/techanapdev/restaurant-management/tools/migrator/internal/canon"
	"github.com/techanapdev/restaurant-management/tools/migrator/internal/mapping"
	"github.com/techanapdev/restaurant-management/tools/migrator/internal/pipeline"
	"github.com/techanapdev/restaurant-management/tools/migrator/internal/store"
)

// maxProblems is how many problems a preview lists; the counts stay exact.
const maxProblems = 2000

// Preview is what a check found, for the import screen. Like the CLI's report
// it holds no names or phones; members are pointed at by row only.
type Preview struct {
	Ready                 bool             `json:"ready"`
	Rows                  int64            `json:"rows"`
	Counts                map[string]Count `json:"counts"`
	Errors                int              `json:"errors"`
	Warnings              int              `json:"warnings"`
	Problems              []Problem        `json:"problems"`
	Missing               mapping.Missing  `json:"missing"`
	MembersWithoutConsent int              `json:"membersWithoutConsent"`
}

type Count struct {
	Created   int `json:"created"`
	Updated   int `json:"updated"`
	Unchanged int `json:"unchanged"`
	KeptEdits int `json:"keptEdits"`
	Rejected  int `json:"rejected"`
}

type Problem struct {
	Level  canon.Level `json:"level"`
	Entity string      `json:"entity"`
	File   string      `json:"file,omitempty"`
	Row    int         `json:"row,omitempty"`
	Key    string      `json:"key,omitempty"`
	Reason string      `json:"reason"`
}

func NewPreview(res *pipeline.Result) *Preview {
	p := &Preview{Rows: res.Stats.Rows, Counts: map[string]Count{}, Problems: []Problem{}, Missing: res.Missing}
	for _, is := range res.Issues {
		// Choices still to make have their own place on the screen.
		if is.File == "mapping.yaml" {
			continue
		}
		p.add(Problem{is.Level, is.Entity, is.File, is.Row, is.Key, is.Reason})
		if is.Level == canon.Error {
			c := p.Counts[is.Entity]
			c.Rejected++
			p.Counts[is.Entity] = c
		}
	}
	for _, m := range res.Data.Members {
		if m.ConsentAt == nil {
			p.MembersWithoutConsent++
		}
	}
	return p
}

// AddResult adds what the database would do with one entity (a dry run).
func (p *Preview) AddResult(entity string, r store.Result, rows map[string]canon.Ref) {
	c := p.Counts[entity]
	c.Created, c.Updated, c.Unchanged, c.KeptEdits = r.Created, r.Updated, r.Unchanged, r.KeptEdits
	c.Rejected += r.Rejected
	if c != (Count{}) {
		p.Counts[entity] = c
	}
	for _, rj := range r.Rejects {
		ref := rows[rj.Key]
		p.add(Problem{canon.Error, entity, ref.File, ref.Row, rj.Key, rj.Reason})
	}
	p.Errors += max(r.Rejected-len(r.Rejects), 0) // the database lists the first 200
}

func (p *Preview) add(x Problem) {
	if x.Level == canon.Error {
		p.Errors++
	} else {
		p.Warnings++
	}
	if x.Entity == canon.Members {
		x.Key = "" // can be a phone, or a name put in the wrong column
	}
	if len(p.Problems) < maxProblems {
		p.Problems = append(p.Problems, x)
	}
}
