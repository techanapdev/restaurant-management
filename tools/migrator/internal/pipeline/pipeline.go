// Package pipeline runs an adapter over a run's files:
//
//	read      one goroutine per file, streaming rows into a bounded channel
//	parse     a worker pool (GOMAXPROCS) running the adapter's pure Parse
//	collect   one goroutine that owns all indexes (no locks): adapter.Collect
//	check     whole-dataset rules (duplicates, references) after everything is read
//
// Channels are bounded, so a slow stage makes the earlier ones wait instead of
// growing memory. A fatal error (unreadable file, cancel) stops every stage.
package pipeline

import (
	"context"
	"runtime"
	"sync"
	"sync/atomic"
	"time"

	"golang.org/x/sync/errgroup"

	"github.com/techanapdev/restaurant-management/tools/migrator/internal/canon"
	"github.com/techanapdev/restaurant-management/tools/migrator/internal/mapping"
	"github.com/techanapdev/restaurant-management/tools/migrator/internal/source"
)

type Options struct {
	Workers int // parse workers; 0 = GOMAXPROCS
	Buffer  int // channel size; 0 = 1024
	MaxRows int // rows per file; 0 = source.MaxRows
}

type Stats struct {
	Files      map[string]int `json:"rows_read"`
	Rows       int64          `json:"rows_total"`
	ReadParse  time.Duration  `json:"read_parse_ns"`
	Check      time.Duration  `json:"check_ns"`
	Workers    int            `json:"workers"`
	PeakHeapMB uint64         `json:"peak_heap_mb"`
}

type Result struct {
	Data    *canon.Dataset
	Issues  []canon.Issue
	Missing mapping.Missing
	Stats   Stats
}

type parsed struct {
	parts  []source.Part
	issues []canon.Issue
}

// Run reads dir with the adapter and returns the checked dataset.
func Run(ctx context.Context, a source.Adapter, dir string, m *mapping.Mapping, o Options) (*Result, error) {
	files, err := a.Files(dir)
	if err != nil {
		return nil, err
	}
	workers := o.Workers
	if workers <= 0 {
		workers = runtime.GOMAXPROCS(0)
	}
	buf := o.Buffer
	if buf <= 0 {
		buf = 1024
	}
	start := time.Now()
	peak := watchHeap()
	stats := Stats{Files: map[string]int{}, Workers: workers}

	g, ctx := errgroup.WithContext(ctx)
	raw := make(chan source.RawRow, buf)
	out := make(chan parsed, buf)

	var rows atomic.Int64
	var mu sync.Mutex // guards stats.Files only
	var readers sync.WaitGroup
	for _, f := range files {
		f.MaxRows = o.MaxRows
		readers.Add(1)
		g.Go(func() error {
			defer readers.Done()
			n, err := source.Read(ctx, f, raw)
			rows.Add(int64(n))
			mu.Lock()
			stats.Files[f.Name()] = n
			mu.Unlock()
			return err
		})
	}
	g.Go(func() error { readers.Wait(); close(raw); return nil })

	var parsers sync.WaitGroup
	for range workers {
		parsers.Add(1)
		g.Go(func() error {
			defer parsers.Done()
			for r := range raw {
				p, is := a.Parse(r)
				select {
				case out <- parsed{p, is}:
				case <-ctx.Done():
					return ctx.Err()
				}
			}
			return nil
		})
	}
	g.Go(func() error { parsers.Wait(); close(out); return nil })

	coll := a.NewCollector(m)
	var issues []canon.Issue
	g.Go(func() error {
		for p := range out {
			for _, part := range p.parts {
				coll.Add(part)
			}
			issues = append(issues, p.issues...)
		}
		return nil
	})
	if err := g.Wait(); err != nil {
		peak.stop()
		return nil, err
	}
	stats.Rows = rows.Load()
	stats.ReadParse = time.Since(start)

	t := time.Now()
	ds, more, miss := coll.Finish()
	issues = append(issues, more...)
	issues = append(issues, Check(ds)...)
	SortIssues(issues)
	stats.Check = time.Since(t)
	stats.PeakHeapMB = peak.stop()
	return &Result{Data: ds, Issues: issues, Missing: miss, Stats: stats}, nil
}

type heapWatch struct {
	done chan struct{}
	peak atomic.Uint64
	wg   sync.WaitGroup
}

// watchHeap samples the live heap every 20ms (a cheap peak estimate).
func watchHeap() *heapWatch {
	h := &heapWatch{done: make(chan struct{})}
	h.wg.Add(1)
	go func() {
		defer h.wg.Done()
		tick := time.NewTicker(20 * time.Millisecond)
		defer tick.Stop()
		for {
			var ms runtime.MemStats
			runtime.ReadMemStats(&ms)
			if ms.HeapAlloc > h.peak.Load() {
				h.peak.Store(ms.HeapAlloc)
			}
			select {
			case <-h.done:
				return
			case <-tick.C:
			}
		}
	}()
	return h
}

func (h *heapWatch) stop() uint64 {
	close(h.done)
	h.wg.Wait()
	return h.peak.Load() >> 20
}
