package serve_test

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/techanapdev/restaurant-management/tools/migrator/internal/canon"
	"github.com/techanapdev/restaurant-management/tools/migrator/internal/report"
	"github.com/techanapdev/restaurant-management/tools/migrator/internal/serve"
	"github.com/techanapdev/restaurant-management/tools/migrator/internal/store"
)

const (
	token = "a-test-token-that-is-long-enough-0123456789"
	path  = "shop/import/file.csv"
	csv   = "ชื่อลูกค้า,เบอร์โทร\nทดสอบ ลับมาก,0812345678\nทดสอบ ซ้ำ,0812345678\nทดสอบ เสีย,12\n"
)

type fakeDB struct {
	step    *store.Step
	fail    error
	staged  *canon.Dataset
	preview *report.Preview
	ready   bool
	ended   int
	applied []string
}

func (f *fakeDB) Claim(_ context.Context, ticket string) (*store.Step, error) {
	if ticket != "good" {
		return nil, errors.New("no")
	}
	return f.step, nil
}
func (f *fakeDB) StepRun(context.Context, string, string) (string, error) { return "run", nil }
func (f *fakeDB) EndStep(_ context.Context, _ string, p any, ready bool) error {
	f.ended++
	f.preview, _ = p.(*report.Preview)
	f.ready = ready
	return nil
}
func (f *fakeDB) StageAll(_ context.Context, _ string, _ []string, d *canon.Dataset) (time.Duration, error) {
	f.staged = d
	return 0, f.fail
}
func (f *fakeDB) DryRun(context.Context, string) (map[string]store.Result, error) {
	return map[string]store.Result{canon.Members: {Entity: canon.Members, Created: 1}}, nil
}
func (f *fakeDB) RejectRows(context.Context, string, string, []string) (map[string]canon.Ref, error) {
	return nil, nil
}
func (f *fakeDB) Apply(_ context.Context, _, entity string) (store.Result, error) {
	f.applied = append(f.applied, entity)
	return store.Result{Entity: entity}, f.fail
}

type env struct {
	db      *fakeDB
	logs    bytes.Buffer
	worker  *httptest.Server
	storage *httptest.Server
}

func start(t *testing.T, step *store.Step) *env {
	t.Helper()
	e := &env{db: &fakeDB{step: step}}
	e.storage = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasSuffix(r.URL.Path, "/moved.csv") {
			http.Redirect(w, r, "http://169.254.169.254/", http.StatusFound)
			return
		}
		_, _ = io.WriteString(w, csv)
	}))
	t.Cleanup(e.storage.Close)
	h, err := serve.New(serve.Config{Token: token, Storage: e.storage.URL, DB: e.db, Log: slog.New(slog.NewJSONHandler(&e.logs, nil))})
	if err != nil {
		t.Fatal(err)
	}
	e.worker = httptest.NewServer(h)
	t.Cleanup(e.worker.Close)
	return e
}

func (e *env) post(t *testing.T, auth, ticket, file, link string) (int, string) {
	t.Helper()
	b, _ := json.Marshal(map[string]any{"ticket": ticket, "files": map[string]string{file: link}})
	req, _ := http.NewRequest(http.MethodPost, e.worker.URL+"/v1/steps", bytes.NewReader(b))
	req.Header.Set("Authorization", "Bearer "+auth)
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	out, _ := io.ReadAll(res.Body)
	return res.StatusCode, string(out)
}

func (e *env) link(file string) string {
	return e.storage.URL + "/storage/v1/object/sign/shop-imports/" + file + "?token=x"
}

func members(step string) *store.Step {
	return &store.Step{Step: step, Source: "mapped-v1", Files: []store.StepFile{{Path: path, Name: "1.csv"}},
		Mapping: json.RawMessage(`{"sheets":[{"file":"1.csv","kind":"members","headerRow":1,"columns":{"name":0,"phone":1}}]}`)}
}

func TestRefusals(t *testing.T) {
	e := start(t, members("check"))
	if code, _ := e.post(t, "wrong", "good", path, e.link(path)); code != http.StatusUnauthorized {
		t.Errorf("wrong token: %d", code)
	}
	if code, _ := e.post(t, token, "stale", path, e.link(path)); code != http.StatusForbidden {
		t.Errorf("bad ticket: %d", code)
	}
	if e.db.ended != 0 {
		t.Error("touched a step it did not claim")
	}
	for name, link := range map[string]string{
		"another host":     "http://169.254.169.254/storage/v1/object/sign/shop-imports/" + path,
		"another file":     e.link("other/import/file.csv"),
		"climbing out":     e.link("shop/import/../../x.csv"),
		"no link":          "",
		"user in the link": strings.Replace(e.link(path), "http://", "http://a@", 1),
	} {
		if code, _ := e.post(t, token, "good", path, link); code != http.StatusInternalServerError {
			t.Errorf("%s: %d", name, code)
		}
	}
	e.db.step = &store.Step{Step: "check", Source: "mapped-v1", Files: []store.StepFile{{Path: "a/b/moved.csv", Name: "1.csv"}}}
	if code, _ := e.post(t, token, "good", "a/b/moved.csv", e.link("a/b/moved.csv")); code != http.StatusInternalServerError {
		t.Errorf("redirect followed: %d", code)
	}
	if e.db.staged != nil {
		t.Error("something was staged")
	}
}

func TestCheck(t *testing.T) {
	e := start(t, members("check"))
	code, body := e.post(t, token, "good", path, e.link(path))
	if code != http.StatusOK || !e.db.ready || len(e.db.staged.Members) != 1 {
		t.Fatalf("%d %s", code, body)
	}
	p := e.db.preview
	if p.Counts[canon.Members].Created != 1 || p.Errors != 1 || p.Warnings != 1 || p.MembersWithoutConsent != 1 {
		t.Errorf("preview: %+v", p)
	}
	b, _ := json.Marshal(p)
	for _, secret := range []string{"ลับมาก", "812345678"} {
		if strings.Contains(string(b)+body+e.logs.String(), secret) {
			t.Errorf("%q left the staging tables", secret)
		}
	}
}

func TestFailureIsQuietAndLetsGo(t *testing.T) {
	e := start(t, members("check"))
	e.db.fail = errors.New(`duplicate key (phone)=(0812345678)`)
	code, body := e.post(t, token, "good", path, e.link(path))
	if code != http.StatusInternalServerError || e.db.ended != 1 || e.db.ready {
		t.Errorf("%d ended %d ready %v", code, e.db.ended, e.db.ready)
	}
	if strings.Contains(body+e.logs.String(), "0812345678") {
		t.Error("the database's error text got out")
	}
}

func TestInspectAndApply(t *testing.T) {
	e := start(t, members("inspect"))
	if code, body := e.post(t, token, "good", path, e.link(path)); code != http.StatusOK || !strings.Contains(body, `"kind":"members"`) {
		t.Errorf("%d %s", code, body)
	}
	e.db.step = &store.Step{Step: "apply", Entity: canon.Items, Run: "run"}
	if code, _ := e.post(t, token, "good", "", ""); code != http.StatusOK || len(e.db.applied) != 1 || e.db.applied[0] != canon.Items {
		t.Errorf("%d %v", code, e.db.applied)
	}
}

func TestConfig(t *testing.T) {
	for _, c := range []serve.Config{{Token: "short", Storage: "https://x.supabase.co"}, {Token: token, Storage: "http://x.supabase.co"}, {Token: token}} {
		if _, err := serve.New(c); err == nil {
			t.Errorf("accepted %+v", c)
		}
	}
}
