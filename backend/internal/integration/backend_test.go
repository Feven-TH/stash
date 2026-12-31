package integration_test

import (
	"bytes"
	"context"
	"crypto/ed25519"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/golang-jwt/jwt/v5"
	"github.com/google/uuid"
	"gorm.io/driver/postgres"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"
	"stash/backend/internal/dto"
	"stash/backend/internal/handlers"
	"stash/backend/internal/metadata"
	"stash/backend/internal/middleware"
	"stash/backend/internal/models"
	"stash/backend/internal/repositories"
	"stash/backend/internal/routes"
	"stash/backend/internal/services"
	"stash/backend/internal/workers"
)

func fixture(t *testing.T) (*gorm.DB, *repositories.Repository, *services.Service) {
	t.Helper()
	dsn := os.Getenv("TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("TEST_DATABASE_URL is unset; PostgreSQL integration tests require a separate test database")
	}
	u, e := url.Parse(dsn)
	if e != nil || !strings.HasSuffix(strings.TrimPrefix(u.Path, "/"), "_test") || dsn == os.Getenv("DATABASE_URL") {
		t.Fatal("TEST_DATABASE_URL must be a distinct postgres URL with database name ending _test")
	}
	db, e := gorm.Open(postgres.Open(dsn), &gorm.Config{Logger: logger.Default.LogMode(logger.Silent)})
	if e != nil {
		t.Fatal("connect to test database:", e)
	}
	base, e := db.DB()
	if e != nil {
		t.Fatal(e)
	}
	schema := "test_" + strings.ReplaceAll(uuid.NewString(), "-", "")
	if e = db.Exec("CREATE SCHEMA " + schema).Error; e != nil {
		t.Fatal(e)
	}
	t.Cleanup(func() { _ = db.Exec("DROP SCHEMA " + schema + " CASCADE").Error; _ = base.Close() })
	q := u.Query()
	q.Set("search_path", schema)
	u.RawQuery = q.Encode()
	scoped, e := gorm.Open(postgres.Open(u.String()), &gorm.Config{Logger: logger.Default.LogMode(logger.Silent)})
	if e != nil {
		t.Fatal(e)
	}
	sqlDB, _ := scoped.DB()
	sqlDB.SetMaxOpenConns(12)
	t.Cleanup(func() { _ = sqlDB.Close() })
	paths, e := filepath.Glob("../../migrations/*.up.sql")
	if e != nil || len(paths) != 4 {
		t.Fatal("expected existing migrations 1–4")
	}
	for _, p := range paths {
		b, e := os.ReadFile(p)
		if e != nil {
			t.Fatal(e)
		}
		if e = scoped.Exec(string(b)).Error; e != nil {
			t.Fatalf("migration %s: %v", p, e)
		}
	}
	r := repositories.New(scoped)
	return scoped, r, services.New(r)
}
func create(t *testing.T, s *services.Service, user, raw string) models.Bookmark {
	t.Helper()
	b, e := s.CreateBookmark(context.Background(), user, dto.CreateBookmark{URL: raw})
	if e != nil {
		t.Fatal(e)
	}
	return b
}
func bucket(t *testing.T, s *services.Service, user, name string) *models.Bucket {
	t.Helper()
	v, e := s.CreateNamed(context.Background(), user, "buckets", name)
	if e != nil {
		t.Fatal(e)
	}
	return v.(*models.Bucket)
}
func tag(t *testing.T, s *services.Service, user, name string) *models.Tag {
	t.Helper()
	v, e := s.CreateNamed(context.Background(), user, "tags", name)
	if e != nil {
		t.Fatal(e)
	}
	return v.(*models.Tag)
}
func list() dto.List { return dto.List{Page: 1, Limit: 20, Sort: "created_desc"} }
func must(t *testing.T, e error) {
	t.Helper()
	if e != nil {
		t.Fatal(e)
	}
}
func TestCRUDSearchOrderingAndOwnership(t *testing.T) {
	db, _, s := fixture(t)
	ctx := context.Background()
	a := create(t, s, "alice", "https://example.com/first?a=1")
	b := create(t, s, "alice", "https://example.com/second")
	other := create(t, s, "bob", "https://example.com/private")
	var jobs int64
	must(t, db.Model(&models.MetadataJob{}).Count(&jobs).Error)
	if jobs != 3 {
		t.Fatal("create did not enqueue")
	}
	for _, op := range []func() error{
		func() error { _, e := s.Bookmark(ctx, "bob", a.ID.String()); return e }, func() error { return s.DeleteBookmark(ctx, "bob", a.ID.String()) }, func() error { return s.Refresh(ctx, "bob", a.ID.String()) },
		func() error {
			_, e := s.PatchBookmark(ctx, "bob", a.ID.String(), dto.PatchBookmark{Title: dto.OptionalString{Set: true}})
			return e
		},
	} {
		if !errors.Is(op(), repositories.ErrNotFound) {
			t.Fatal("ownership leak")
		}
	}
	title := "Quantum reading"
	_, e := s.PatchBookmark(ctx, "alice", a.ID.String(), dto.PatchBookmark{Title: dto.OptionalString{Set: true, Value: &title}})
	must(t, e)
	one := bucket(t, s, "alice", "Reading")
	two := bucket(t, s, "alice", "Later")
	foreign := bucket(t, s, "bob", "Private")
	label := tag(t, s, "alice", "astronomy")
	foreignTag := tag(t, s, "bob", "secret")
	if e = s.BucketItems(ctx, "alice", one.ID.String(), []string{other.ID.String()}, false); !errors.Is(e, repositories.ErrNotFound) {
		t.Fatal("cross-owner bucket assignment")
	}
	if e = s.BookmarkTag(ctx, "alice", a.ID.String(), foreignTag.ID.String(), true); !errors.Is(e, repositories.ErrNotFound) {
		t.Fatal("cross-owner tag assignment")
	}
	if e = s.BucketItems(ctx, "alice", foreign.ID.String(), []string{a.ID.String()}, false); !errors.Is(e, repositories.ErrNotFound) {
		t.Fatal("cross-owner bucket")
	}
	must(t, s.BucketItems(ctx, "alice", one.ID.String(), []string{a.ID.String(), b.ID.String()}, false))
	must(t, s.BucketItems(ctx, "alice", two.ID.String(), []string{a.ID.String()}, false))
	must(t, s.BookmarkTag(ctx, "alice", a.ID.String(), label.ID.String(), true))
	must(t, s.BookmarkTag(ctx, "alice", a.ID.String(), label.ID.String(), true))
	f := list()
	f.Search = "astronomy"
	f.Tag = label.ID.String()
	f.Bucket = one.ID.String()
	rows, p, e := s.ListBookmarks(ctx, "alice", f)
	must(t, e)
	if len(rows) != 1 || p.Total != 1 || rows[0].ID != a.ID {
		t.Fatal("combined tag search/filter", rows, p)
	}
	f.Inbox = true
	rows, _, e = s.ListBookmarks(ctx, "alice", f)
	must(t, e)
	if len(rows) != 0 {
		t.Fatal("inbox filter ignored")
	}
	f = list()
	f.Search = "quantum"
	rows, _, e = s.ListBookmarks(ctx, "alice", f)
	must(t, e)
	if len(rows) != 1 {
		t.Fatal("generated vector search")
	}
	must(t, s.BucketItems(ctx, "alice", one.ID.String(), []string{b.ID.String(), a.ID.String()}, true))
	f = list()
	f.Bucket = one.ID.String()
	f.Sort = "position"
	f.Limit = 1
	rows, p, e = s.ListBookmarks(ctx, "alice", f)
	must(t, e)
	if len(rows) != 1 || rows[0].ID != b.ID || p.Total != 2 {
		t.Fatal("order/page 1")
	}
	f.Page = 2
	rows, _, e = s.ListBookmarks(ctx, "alice", f)
	must(t, e)
	if len(rows) != 1 || rows[0].ID != a.ID {
		t.Fatal("order/page 2")
	}
	if e = s.BucketItems(ctx, "alice", one.ID.String(), []string{a.ID.String()}, true); !errors.Is(e, repositories.ErrInvalid) {
		t.Fatal("partial permutation accepted")
	}
	v, e := s.PatchNamed(ctx, "alice", "buckets", one.ID.String(), "New name")
	must(t, e)
	if v.(*models.Bucket).Name != "New name" {
		t.Fatal("bucket patch")
	}
	_, e = s.PatchNamed(ctx, "alice", "tags", label.ID.String(), "space")
	must(t, e)
	must(t, s.RemoveBucketItem(ctx, "alice", one.ID.String(), b.ID.String()))
	must(t, s.BookmarkTag(ctx, "alice", a.ID.String(), label.ID.String(), false))
	must(t, s.DeleteNamed(ctx, "alice", "buckets", one.ID.String()))
	must(t, s.DeleteNamed(ctx, "alice", "buckets", two.ID.String()))
	_, e = s.Bookmark(ctx, "alice", a.ID.String())
	must(t, e)
	f = list()
	f.Inbox = true
	rows, p, e = s.ListBookmarks(ctx, "alice", f)
	must(t, e)
	if len(rows) != 2 || p.Total != 2 {
		t.Fatal("derived inbox")
	}
	must(t, s.DeleteNamed(ctx, "alice", "tags", label.ID.String()))
	must(t, s.DeleteBookmark(ctx, "alice", a.ID.String()))
	must(t, db.Model(&models.MetadataJob{}).Where("bookmark_id = ?", a.ID).Count(&jobs).Error)
	if jobs != 0 {
		t.Fatal("job cascade")
	}
}
func TestConcurrentDuplicateAndAtomicCreation(t *testing.T) {
	db, _, s := fixture(t)
	var wg sync.WaitGroup
	results := make(chan error, 12)
	for i := 0; i < 12; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			_, e := s.CreateBookmark(context.Background(), "alice", dto.CreateBookmark{URL: "https://EXAMPLE.COM:443/shared#fragment"})
			results <- e
		}()
	}
	wg.Wait()
	close(results)
	success, conflicts := 0, 0
	for e := range results {
		if e == nil {
			success++
		} else if errors.Is(e, repositories.ErrConflict) {
			conflicts++
		} else {
			t.Fatal(e)
		}
	}
	if success != 1 || conflicts != 11 {
		t.Fatalf("success=%d conflicts=%d", success, conflicts)
	}
	var n int64
	must(t, db.Model(&models.MetadataJob{}).Count(&n).Error)
	if n != 1 {
		t.Fatal("duplicate jobs")
	}
	// Force only the queue insertion to fail and verify the bookmark insert rolls back.
	must(t, db.Exec(`ALTER TABLE metadata_jobs ADD CONSTRAINT test_reject_jobs CHECK (status <> 'pending') NOT VALID`).Error)
	_, e := s.CreateBookmark(context.Background(), "alice", dto.CreateBookmark{URL: "https://example.com/rollback"})
	if e == nil {
		t.Fatal("expected queue error")
	}
	must(t, db.Model(&models.Bookmark{}).Where("url = ?", "https://example.com/rollback").Count(&n).Error)
	if n != 0 {
		t.Fatal("orphan bookmark after queue failure")
	}
}
func TestQueueConcurrencyRetriesLeasesAndManualEdits(t *testing.T) {
	db, r, s := fixture(t)
	ctx := context.Background()
	for i := 0; i < 10; i++ {
		create(t, s, "alice", fmt.Sprintf("https://example.com/%d", i))
	}
	var wg sync.WaitGroup
	out := make(chan *repositories.ClaimedJob, 10)
	errs := make(chan error, 10)
	for i := 0; i < 10; i++ {
		wg.Add(1)
		go func() { defer wg.Done(); j, e := r.Claim(ctx, time.Minute); out <- j; errs <- e }()
	}
	wg.Wait()
	close(out)
	close(errs)
	for e := range errs {
		must(t, e)
	}
	seen := map[uuid.UUID]bool{}
	var selected *repositories.ClaimedJob
	for j := range out {
		if j == nil || seen[j.ID] {
			t.Fatal("duplicate or missing job claim")
		}
		seen[j.ID] = true
		selected = j
		must(t, r.Finish(ctx, j, metadata.Result{Title: "fetched"}, nil))
	}
	if len(seen) != 10 {
		t.Fatal("lost claims")
	}
	b, e := s.Bookmark(ctx, "alice", selected.BookmarkID.String())
	must(t, e)
	must(t, s.Refresh(ctx, "alice", b.ID.String()))
	must(t, s.Refresh(ctx, "alice", b.ID.String()))
	j, e := r.Claim(ctx, time.Minute)
	must(t, e)
	if j == nil || j.Attempts != 1 {
		t.Fatal("refresh retry reset")
	}
	must(t, s.Refresh(ctx, "alice", b.ID.String()))
	_, e = s.PatchBookmark(ctx, "alice", b.ID.String(), dto.PatchBookmark{Title: dto.OptionalString{Set: true}, Description: dto.OptionalString{Set: true}})
	must(t, e)
	must(t, r.Finish(ctx, j, metadata.Result{Title: "overwrite", Description: "overwrite", ThumbnailURL: "https://example.com/image"}, nil))
	b, e = s.Bookmark(ctx, "alice", b.ID.String())
	must(t, e)
	if b.Title != nil || b.Description != nil || b.MetadataStatus != "completed" || b.MetadataFetchedAt == nil {
		t.Fatal("manual clear lost", b)
	}
	must(t, s.Refresh(ctx, "alice", b.ID.String()))
	for attempt := 1; attempt <= 4; attempt++ {
		j, e = r.Claim(ctx, time.Minute)
		must(t, e)
		if j == nil || j.Attempts != attempt {
			t.Fatalf("attempt %d: %+v", attempt, j)
		}
		must(t, r.Finish(ctx, j, metadata.Result{}, errors.New("unreachable")))
		var state models.MetadataJob
		must(t, db.First(&state, "id = ?", j.ID).Error)
		expected := "pending"
		if attempt == 4 {
			expected = "failed"
		}
		if state.Status != expected || state.LockToken != nil || state.LockedAt != nil {
			t.Fatalf("retry state: %+v", state)
		}
		if attempt < 4 {
			if state.NextAttemptAt.Before(time.Now().Add(time.Second)) {
				t.Fatal("missing backoff")
			}
			must(t, db.Model(&state).Update("next_attempt_at", time.Now().Add(-time.Second)).Error)
		}
	}
	must(t, s.Refresh(ctx, "alice", b.ID.String()))
	old, e := r.Claim(ctx, time.Minute)
	must(t, e)
	must(t, db.Model(&models.MetadataJob{}).Where("id = ?", old.ID).Update("locked_at", time.Now().Add(-2*time.Minute)).Error)
	fresh, e := r.Claim(ctx, time.Minute)
	must(t, e)
	if fresh == nil || fresh.ID != old.ID || *fresh.LockToken == *old.LockToken || fresh.Attempts != 2 {
		t.Fatal("lease not recovered")
	}
	must(t, r.Finish(ctx, old, metadata.Result{Title: "stale"}, nil))
	var state models.MetadataJob
	must(t, db.First(&state, "id = ?", fresh.ID).Error)
	if state.Status != "processing" || *state.LockToken != *fresh.LockToken {
		t.Fatal("stale worker overwrote lease")
	}
	must(t, r.Finish(ctx, fresh, metadata.Result{}, nil))
	// Expired fourth claims become failed without violating attempts <= 4.
	must(t, s.Refresh(ctx, "alice", b.ID.String()))
	old, e = r.Claim(ctx, time.Minute)
	must(t, e)
	must(t, db.Model(&models.MetadataJob{}).Where("id = ?", old.ID).Updates(map[string]any{"attempts": 4, "locked_at": time.Now().Add(-2 * time.Minute)}).Error)
	fresh, e = r.Claim(ctx, time.Minute)
	must(t, e)
	if fresh != nil {
		t.Fatal("fifth attempt claimed")
	}
	must(t, db.First(&state, "id = ?", old.ID).Error)
	if state.Status != "failed" {
		t.Fatal("exhausted lease not failed")
	}
}
func TestHTTPAuthenticationValidationAndIsolation(t *testing.T) {
	db, r, s := fixture(t)
	sqlDB, _ := db.DB()
	gin.SetMode(gin.TestMode)
	pub, key, _ := ed25519.GenerateKey(rand.Reader)
	jwks := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_ = json.NewEncoder(w).Encode(map[string]any{"keys": []any{map[string]any{"kid": "test", "kty": "OKP", "crv": "Ed25519", "x": base64.RawURLEncoding.EncodeToString(pub)}}})
	}))
	defer jwks.Close()
	router := routes.New(handlers.New(services.New(r)), middleware.NewVerifier("https://auth.example/neondb/auth", jwks.URL), sqlDB, []string{"https://app.example"})
	token := func(user string) string {
		tok := jwt.NewWithClaims(jwt.SigningMethodEdDSA, jwt.RegisteredClaims{Subject: user, Issuer: "https://auth.example", Audience: jwt.ClaimStrings{"https://auth.example"}, ExpiresAt: jwt.NewNumericDate(time.Now().Add(time.Hour))})
		tok.Header["kid"] = "test"
		raw, _ := tok.SignedString(key)
		return raw
	}
	call := func(method, path, body, auth string) *httptest.ResponseRecorder {
		t.Helper()
		req := httptest.NewRequest(method, path, bytes.NewBufferString(body))
		if body != "" {
			req.Header.Set("Content-Type", "application/json")
		}
		if auth != "" {
			req.Header.Set("Authorization", "Bearer "+auth)
		}
		res := httptest.NewRecorder()
		router.ServeHTTP(res, req)
		return res
	}
	if res := call("GET", "/health", "", ""); res.Code != 200 {
		t.Fatal(res.Code)
	}
	for _, path := range []string{"/api/v1/bookmarks", "/api/v1/buckets", "/api/v1/tags"} {
		if res := call("GET", path, "", ""); res.Code != 401 {
			t.Fatalf("unprotected %s", path)
		}
	}
	if res := call("GET", "/api/v1/bookmarks", "", "bad-token"); res.Code != 401 {
		t.Fatal(res.Code)
	}
	a := create(t, s, "alice", "https://example.com/private")
	if res := call("GET", "/api/v1/bookmarks/"+a.ID.String(), "", token("bob")); res.Code != 404 {
		t.Fatal("HTTP ownership", res.Code, res.Body)
	}
	for _, tc := range []struct {
		method, path, body string
		status             int
	}{
		{"POST", "/api/v1/bookmarks", `{"url":"https://example.com/new"}`, 201},
		{"POST", "/api/v1/bookmarks", `{"url":"https://example.com/new"}`, 409},
		{"POST", "/api/v1/bookmarks", `{"url":"file:///etc/passwd"}`, 400},
		{"POST", "/api/v1/bookmarks", `{"url":"https://example.com/x","user_id":"bob"}`, 400},
		{"POST", "/api/v1/bookmarks", `{"url":"https://example.com/x"} {}`, 400},
		{"PATCH", "/api/v1/bookmarks/" + a.ID.String(), `{"title":null}`, 200},
		{"PATCH", "/api/v1/bookmarks/" + a.ID.String(), `{}`, 400},
		{"GET", "/api/v1/bookmarks?limit=0", "", 400},
		{"GET", "/api/v1/bookmarks?inbox=maybe", "", 400},
		{"GET", "/api/v1/bookmarks?sort=position", "", 400},
		{"GET", "/api/v1/bookmarks/not-a-uuid", "", 400},
		{"GET", "/api/v1/bookmarks?q=x&q=y", "", 400},
	} {
		res := call(tc.method, tc.path, tc.body, token("alice"))
		if res.Code != tc.status {
			t.Errorf("%s %s: %d want %d: %s", tc.method, tc.path, res.Code, tc.status, res.Body)
		}
	}

	// Exercise the extended JSON contract through the actual HTTP handlers and DB.
	group := bucket(t, s, "alice", "HTTP collection")
	label := tag(t, s, "alice", "HTTP-PartialTag")
	body := fmt.Sprintf(`{"url":"https://example.com/http-assigned","title":"Searchable interfaces","bucket_id":%q,"tag_ids":[%q]}`, group.ID.String(), label.ID.String())
	created := call("POST", "/api/v1/bookmarks", body, token("alice"))
	if created.Code != 201 {
		t.Fatal("assigned HTTP create", created.Code, created.Body)
	}
	var envelope struct {
		Data models.Bookmark `json:"data"`
	}
	must(t, json.Unmarshal(created.Body.Bytes(), &envelope))
	searchURL := "/api/v1/bookmarks?q=INTER%20partial&bucket_id=" + group.ID.String() + "&tag_id=" + label.ID.String() + "&limit=1"
	found := call("GET", searchURL, "", token("alice"))
	var page struct {
		Data       []models.Bookmark `json:"data"`
		Pagination dto.Page          `json:"pagination"`
	}
	must(t, json.Unmarshal(found.Body.Bytes(), &page))
	if found.Code != 200 || page.Pagination.Total != 1 || len(page.Data) != 1 || page.Data[0].ID != envelope.Data.ID {
		t.Fatal("HTTP partial search", found.Code, found.Body)
	}
	cleared := call("PATCH", "/api/v1/bookmarks/"+envelope.Data.ID.String(), `{"tag_ids":[],"bucket_ids":[]}`, token("alice"))
	if cleared.Code != 200 {
		t.Fatal("HTTP assignment clear", cleared.Code, cleared.Body)
	}
	found = call("GET", searchURL, "", token("alice"))
	must(t, json.Unmarshal(found.Body.Bytes(), &page))
	if found.Code != 200 || page.Pagination.Total != 0 {
		t.Fatal("HTTP assignments not cleared")
	}
	if res := call("POST", "/api/v1/bookmarks", fmt.Sprintf(`{"url":"https://example.com/invalid-tags","tag_ids":[%q,%q]}`, label.ID.String(), label.ID.String()), token("alice")); res.Code != 400 {
		t.Fatal("duplicate HTTP tag IDs", res.Code)
	}
	req := httptest.NewRequest("OPTIONS", "/api/v1/bookmarks", nil)
	req.Header.Set("Origin", "https://app.example")
	req.Header.Set("Access-Control-Request-Method", "POST")
	res := httptest.NewRecorder()
	router.ServeHTTP(res, req)
	if res.Code != 204 || res.Header().Get("Access-Control-Allow-Origin") != "https://app.example" {
		t.Fatal("CORS preflight")
	}
	req.Header.Set("Origin", "https://evil.example")
	res = httptest.NewRecorder()
	router.ServeHTTP(res, req)
	if res.Code != 403 {
		t.Fatal("unexpected origin allowed")
	}
}

type stubFetcher struct{}

func (stubFetcher) Fetch(ctx context.Context, raw string) (metadata.Result, error) {
	return metadata.Result{Title: "Asynchronous metadata"}, nil
}
func TestWorkerPoolLifecycleAndLegacyRefresh(t *testing.T) {
	db, r, s := fixture(t)
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	b := create(t, s, "alice", "https://example.com/async")
	// Migration 3 only backfilled pending rows. Refresh also repairs older completed rows without jobs.
	must(t, db.Where("bookmark_id = ?", b.ID).Delete(&models.MetadataJob{}).Error)
	must(t, db.Model(&models.Bookmark{}).Where("id = ?", b.ID).Update("metadata_status", "completed").Error)
	must(t, s.Refresh(ctx, "alice", b.ID.String()))
	pool := workers.New(r, stubFetcher{}, 3, 10*time.Millisecond, time.Minute, time.Second)
	pool.Start(ctx)
	deadline := time.Now().Add(3 * time.Second)
	for {
		var current models.Bookmark
		must(t, db.First(&current, "id = ?", b.ID).Error)
		if current.MetadataStatus == "completed" && current.Title != nil && *current.Title == "Asynchronous metadata" {
			break
		}
		if time.Now().After(deadline) {
			cancel()
			pool.Wait()
			t.Fatal("worker pool did not process queued bookmark")
		}
		time.Sleep(10 * time.Millisecond)
	}
	cancel()
	pool.Wait()
}
