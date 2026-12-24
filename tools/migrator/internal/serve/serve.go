// Package serve runs the migrator as a small HTTP worker for the setup team's
// import screen. It has one job endpoint, POST /v1/steps, called only by our
// web server.
//
// A request carries a one-time ticket the database gave to the signed-in
// person, and short-lived links to the files they uploaded. The worker redeems
// the ticket (the database checks the person again), does that one step with the
// same code as the CLI, and answers. Nothing is kept between requests, so it
// can run anywhere, including where instances come and go.
package serve

import (
	"context"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgconn"

	"github.com/techanapdev/restaurant-management/tools/migrator/internal/canon"
	"github.com/techanapdev/restaurant-management/tools/migrator/internal/mapping"
	"github.com/techanapdev/restaurant-management/tools/migrator/internal/pipeline"
	"github.com/techanapdev/restaurant-management/tools/migrator/internal/report"
	"github.com/techanapdev/restaurant-management/tools/migrator/internal/source"
	"github.com/techanapdev/restaurant-management/tools/migrator/internal/source/loyverse"
	"github.com/techanapdev/restaurant-management/tools/migrator/internal/source/mapped"
	"github.com/techanapdev/restaurant-management/tools/migrator/internal/source/template"
	"github.com/techanapdev/restaurant-management/tools/migrator/internal/store"
)

const (
	stepTimeout = 5 * time.Minute // shorter than the ticket's 6 minutes
	maxBody     = 64 << 10
	bucket      = "shop-imports"
)

// DB is what a step needs from the database (store.Store).
type DB interface {
	Claim(ctx context.Context, ticket string) (*store.Step, error)
	StepRun(ctx context.Context, ticket, fileHash string) (string, error)
	EndStep(ctx context.Context, ticket string, preview any, ready bool) error
	StageAll(ctx context.Context, run string, entities []string, d *canon.Dataset) (time.Duration, error)
	DryRun(ctx context.Context, run string) (map[string]store.Result, error)
	RejectRows(ctx context.Context, run, entity string, keys []string) (map[string]canon.Ref, error)
	Apply(ctx context.Context, run, entity string) (store.Result, error)
}

type Config struct {
	Token   string // shared with our web server
	Storage string // origin files may be fetched from, e.g. https://<ref>.supabase.co
	DB      DB
	Log     *slog.Logger
	// Jobs is how many steps may run at once; each can hold a whole file in memory.
	Jobs int
}

type server struct {
	Config
	origin *url.URL
	client *http.Client
	slots  chan struct{}
}

func New(c Config) (http.Handler, error) {
	if len(c.Token) < 32 {
		return nil, errors.New("MIGRATOR_TOKEN must be at least 32 characters")
	}
	o, err := url.Parse(c.Storage)
	local := err == nil && (o.Hostname() == "127.0.0.1" || o.Hostname() == "localhost")
	if err != nil || o.Host == "" || (o.Scheme != "https" && (o.Scheme != "http" || !local)) {
		return nil, errors.New("MIGRATOR_STORAGE_ORIGIN must be the https address of our Supabase project")
	}
	s := &server{Config: c, origin: o, slots: make(chan struct{}, max(c.Jobs, 1)), client: &http.Client{
		Timeout:       time.Minute,
		CheckRedirect: func(*http.Request, []*http.Request) error { return errors.New("redirect refused") },
	}}
	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusNoContent) })
	mux.HandleFunc("POST /v1/steps", s.step)
	return mux, nil
}

type request struct {
	Ticket string `json:"ticket"`
	// Storage path -> signed link. Paths come from the ticket; a link is only
	// followed when it is for that path on our own storage.
	Files map[string]string `json:"files"`
}

func (s *server) step(w http.ResponseWriter, r *http.Request) {
	given, _ := strings.CutPrefix(r.Header.Get("Authorization"), "Bearer ")
	a, b := sha256.Sum256([]byte(given)), sha256.Sum256([]byte(s.Token))
	if subtle.ConstantTimeCompare(a[:], b[:]) != 1 {
		answer(w, http.StatusUnauthorized, "", nil)
		return
	}
	var req request
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, maxBody)).Decode(&req); err != nil || req.Ticket == "" {
		answer(w, http.StatusBadRequest, "คำขอไม่ถูกต้อง", nil)
		return
	}
	select {
	case s.slots <- struct{}{}:
		defer func() { <-s.slots }()
	default:
		answer(w, http.StatusServiceUnavailable, "มีงานนำเข้าอื่นกำลังทำอยู่ ลองใหม่ในอีกสักครู่", nil)
		return
	}
	ctx, stop := context.WithTimeout(r.Context(), stepTimeout)
	defer stop()

	start := time.Now()
	st, err := s.DB.Claim(ctx, req.Ticket)
	if err != nil {
		s.Log.Warn("ticket refused", "sqlstate", sqlState(err))
		answer(w, http.StatusForbidden, "เริ่มขั้นตอนนี้ไม่ได้ สิทธิ์เข้าร้านอาจหมดอายุ โหลดหน้าใหม่แล้วลองอีกครั้ง", nil)
		return
	}
	out, preview, ready, err := s.do(ctx, st, req)
	// Always let go of the step, even when the caller has gone away.
	end, cancel := context.WithTimeout(context.WithoutCancel(ctx), 10*time.Second)
	defer cancel()
	if e := s.DB.EndStep(end, req.Ticket, preview, ready && err == nil); e != nil && err == nil {
		err = e
	}
	// Never the error's text: database errors can quote names and phones.
	attrs := []any{"step", st.Step, "entity", st.Entity, "source", st.Source, "ms", time.Since(start).Milliseconds()}
	if err != nil {
		status, msg := explain(err)
		s.Log.Error("step failed", append(attrs, "status", status, "sqlstate", sqlState(err), "kind", fmt.Sprintf("%T", err))...)
		answer(w, status, msg, nil)
		return
	}
	s.Log.Info("step done", attrs...)
	answer(w, http.StatusOK, "", out)
}

func (s *server) do(ctx context.Context, st *store.Step, req request) (out, preview any, ready bool, err error) {
	if st.Step == "apply" {
		out, err = s.DB.Apply(ctx, st.Run, st.Entity)
		return out, nil, false, err
	}
	dir, err := os.MkdirTemp("", "import-")
	if err != nil {
		return nil, nil, false, err
	}
	defer os.RemoveAll(dir)
	var names []string
	for _, f := range st.Files {
		name := filepath.Base(f.Name)
		if err := s.fetch(ctx, req.Files[f.Path], f.Path, filepath.Join(dir, name)); err != nil {
			return nil, nil, false, err
		}
		if err := source.CheckUpload(filepath.Join(dir, name)); err != nil {
			return nil, nil, false, err
		}
		names = append(names, name)
	}
	if st.Step == "inspect" {
		found, err := mapped.Inspect(ctx, dir, names)
		return map[string]any{"sheets": found}, nil, false, err
	}
	p, err := s.check(ctx, st, req.Ticket, dir)
	if err != nil {
		return nil, nil, false, err
	}
	return map[string]any{"ready": p.Ready}, p, p.Ready, nil
}

// fetch downloads one uploaded file, only from our bucket and only that file.
func (s *server) fetch(ctx context.Context, link, path, to string) error {
	u, err := url.Parse(link)
	if err != nil || u.Scheme != s.origin.Scheme || u.Host != s.origin.Host || u.User != nil ||
		u.Path != "/storage/v1/object/sign/"+bucket+"/"+path {
		return errors.New("link is not for this file")
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, u.String(), nil)
	if err != nil {
		return errors.New("bad link")
	}
	res, err := s.client.Do(req)
	if err != nil {
		return errors.New("storage did not answer") // the original error quotes the signed link
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return &source.UserError{Message: "ไม่พบไฟล์ที่อัปโหลดไว้ ลองอัปโหลดใหม่"}
	}
	f, err := os.OpenFile(to, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0o600)
	if err != nil {
		return err
	}
	_, err = io.Copy(f, io.LimitReader(res.Body, source.WebFileBytes+1)) // one over: CheckUpload says it is too big
	return errors.Join(err, f.Close())
}

// adapterFor picks the reader for an import's source.
func adapterFor(src string, m *mapping.Mapping) (source.Adapter, error) {
	switch src {
	case "template-v1":
		return template.Adapter{}, nil
	case "loyverse":
		return loyverse.Adapter{}, nil
	case mapped.Name:
		return mapped.New(m)
	}
	return nil, fmt.Errorf("unknown source %q", src)
}

func (s *server) check(ctx context.Context, st *store.Step, ticket, dir string) (*report.Preview, error) {
	m, err := mapping.Parse(st.Mapping)
	if err != nil {
		return nil, &source.UserError{Message: "การจับคู่ไม่ถูกต้อง ตรวจอีกครั้ง"}
	}
	a, err := adapterFor(st.Source, m)
	if err != nil {
		return nil, err
	}
	res, err := pipeline.Run(ctx, a, dir, m, pipeline.Options{MaxRows: source.WebRows})
	if err != nil {
		return nil, err
	}
	if res.Stats.Rows == 0 {
		return nil, &source.UserError{Message: "ไม่พบข้อมูลในไฟล์ ตรวจว่าเลือกไฟล์ถูก และหัวตารางอยู่ครบ"}
	}
	p := report.NewPreview(res)
	if len(res.Missing.Branches) > 0 {
		return p, nil // a person has to say which branch is which first
	}
	hash, err := source.Hash(a, dir)
	if err != nil {
		return nil, err
	}
	run, err := s.DB.StepRun(ctx, ticket, hash)
	if err != nil {
		return nil, err
	}
	if _, err := s.DB.StageAll(ctx, run, canon.Order, res.Data); err != nil {
		return nil, err
	}
	dry, err := s.DB.DryRun(ctx, run)
	if err != nil {
		return nil, err
	}
	for _, e := range canon.Order {
		keys := []string{}
		for _, r := range dry[e].Rejects {
			keys = append(keys, r.Key)
		}
		refs, err := s.DB.RejectRows(ctx, run, e, keys)
		if err != nil {
			return nil, err
		}
		p.AddResult(e, dry[e], refs)
	}
	p.Ready = true
	return p, nil
}

func sqlState(err error) string {
	var pg *pgconn.PgError
	if errors.As(err, &pg) {
		return pg.Code
	}
	return ""
}

// explain turns an error into what the person sees. Unknown ones stay generic.
func explain(err error) (int, string) {
	var ue *source.UserError
	switch {
	case errors.As(err, &ue):
		return http.StatusUnprocessableEntity, ue.Message
	case errors.Is(err, source.ErrTooManyRows):
		return http.StatusUnprocessableEntity, fmt.Sprintf("ไฟล์มีเกิน %d แถว แบ่งไฟล์แล้วนำเข้าทีละส่วน", source.WebRows)
	case errors.Is(err, source.ErrTooManyColumns):
		return http.StatusUnprocessableEntity, fmt.Sprintf("ตารางมีเกิน %d คอลัมน์", source.MaxColumns)
	case errors.Is(err, context.DeadlineExceeded):
		return http.StatusGatewayTimeout, "ใช้เวลานานเกินไป ลองใหม่ หรือแบ่งไฟล์ให้เล็กลง"
	case sqlState(err) == "42501":
		return http.StatusForbidden, "สิทธิ์เข้าร้านหมดอายุ หรือเจ้าของยังไม่อนุมัติ"
	}
	return http.StatusInternalServerError, "ทำขั้นตอนนี้ไม่สำเร็จ ไม่มีอะไรถูกบันทึก ลองใหม่อีกครั้ง"
}

func answer(w http.ResponseWriter, status int, message string, data any) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(map[string]any{"message": message, "data": data})
}
