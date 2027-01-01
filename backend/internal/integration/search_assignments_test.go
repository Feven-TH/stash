package integration_test

import (
	"context"
	"errors"
	"strings"
	"testing"

	"stash/backend/internal/dto"
	"stash/backend/internal/models"
	"stash/backend/internal/repositories"
)

func TestPartialSearchFieldsFiltersAndPagination(t *testing.T) {
	_, _, s := fixture(t)
	ctx := context.Background()
	owner := "search-owner"
	collection := bucket(t, s, owner, "Research")
	label := tag(t, s, owner, "MixedCase-Typography")
	secondLabel := tag(t, s, owner, "Typography-again")
	title, description := "Designing thoughtful interfaces", "An ARCHITECTURAL notebook with 50%_literal\\text"
	b, e := s.CreateBookmark(ctx, owner, dto.CreateBookmark{URL: "https://example.com/PartialPath", Title: dto.OptionalString{Set: true, Value: &title}, Description: dto.OptionalString{Set: true, Value: &description}, BucketID: strptr(collection.ID.String()), TagIDs: []string{label.ID.String(), secondLabel.ID.String()}})
	must(t, e)
	create(t, s, owner, "https://example.com/unrelated")
	foreign := create(t, s, "other-owner", "https://example.com/PartialPath")
	must(t, s.BookmarkTag(ctx, "other-owner", foreign.ID.String(), tag(t, s, "other-owner", "MixedCase-Typography").ID.String(), true))
	for _, query := range []string{"SIGNing", "chitect", "partialp", "case-typo", "INTER arch TYPO", `50%_literal\text`} {
		f := list()
		f.Search = query
		rows, p, e := s.ListBookmarks(ctx, owner, f)
		must(t, e)
		if p.Total != 1 || len(rows) != 1 || rows[0].ID != b.ID {
			t.Fatalf("query %q: total=%d rows=%d", query, p.Total, len(rows))
		}
	}
	for _, query := range []string{"%", "_", `\`} {
		f := list()
		f.Search = query
		rows, p, e := s.ListBookmarks(ctx, owner, f)
		must(t, e)
		if p.Total != 1 || len(rows) != 1 || rows[0].ID != b.ID {
			t.Fatalf("wildcard %q was not literal", query)
		}
	}
	f := list()
	f.Search = "typo"
	f.Bucket = collection.ID.String()
	f.Tag = label.ID.String()
	f.Status = "pending"
	f.Sort = "position"
	f.Limit = 1
	rows, p, e := s.ListBookmarks(ctx, owner, f)
	must(t, e)
	if p.Total != 1 || len(rows) != 1 {
		t.Fatal("combined filters or duplicate tag count", p)
	}
	f.Page = 2
	rows, p, e = s.ListBookmarks(ctx, owner, f)
	must(t, e)
	if p.Total != 1 || len(rows) != 0 {
		t.Fatal("search pagination", p)
	}
	f.Page = 1
	f.Inbox = true
	rows, p, e = s.ListBookmarks(ctx, owner, f)
	must(t, e)
	if p.Total != 0 || len(rows) != 0 {
		t.Fatal("Inbox and collection must intersect")
	}
	f = list()
	f.Search = "   \t "
	_, p, e = s.ListBookmarks(ctx, owner, f)
	must(t, e)
	if p.Total != 2 {
		t.Fatal("whitespace search must match all owned rows")
	}
	// Multiple matching rows exercise stable pages with a correct total.
	for i := 0; i < 3; i++ {
		create(t, s, owner, "https://example.com/partial-pagination-"+strings.Repeat("x", i+1))
	}
	f = list()
	f.Search = "PARTIAL"
	f.Limit = 2
	first, p, e := s.ListBookmarks(ctx, owner, f)
	must(t, e)
	f.Page = 2
	second, q, e := s.ListBookmarks(ctx, owner, f)
	must(t, e)
	if p.Total != 4 || q.Total != 4 || len(first) != 2 || len(second) != 2 {
		t.Fatal("partial pagination totals")
	}
	seen := map[string]bool{}
	for _, row := range append(first, second...) {
		if seen[row.ID.String()] {
			t.Fatal("duplicate across pages")
		}
		seen[row.ID.String()] = true
	}
}
func strptr(s string) *string { return &s }

func TestTransactionalBookmarkAssignments(t *testing.T) {
	db, _, s := fixture(t)
	ctx := context.Background()
	owner := "assignment-owner"
	bucketA, bucketB := bucket(t, s, owner, "A"), bucket(t, s, owner, "B")
	tagA, tagB := tag(t, s, owner, "A"), tag(t, s, owner, "B")
	foreignBucket, foreignTag := bucket(t, s, "other", "private"), tag(t, s, "other", "private")
	for i, in := range []dto.CreateBookmark{
		{BucketID: strptr(foreignBucket.ID.String()), TagIDs: []string{tagA.ID.String()}},
		{BucketID: strptr(bucketA.ID.String()), TagIDs: []string{foreignTag.ID.String()}},
		{TagIDs: []string{tagA.ID.String(), tagA.ID.String()}},
		{BucketID: strptr("")},
	} {
		in.URL = "https://example.com/invalid-" + strings.Repeat("x", i+1)
		_, e := s.CreateBookmark(ctx, owner, in)
		if e == nil {
			t.Fatal("invalid create succeeded")
		}
	}
	var count int64
	for _, model := range []any{&models.Bookmark{}, &models.MetadataJob{}, &models.BucketItem{}, &models.BookmarkTag{}} {
		must(t, db.Model(model).Count(&count).Error)
		if count != 0 {
			t.Fatalf("invalid create left %T rows", model)
		}
	}
	b, e := s.CreateBookmark(ctx, owner, dto.CreateBookmark{URL: "https://example.com/assigned", BucketID: strptr(bucketA.ID.String()), TagIDs: []string{tagA.ID.String(), tagB.ID.String()}})
	must(t, e)
	assertCount := func(model any, where string, want int64) {
		t.Helper()
		must(t, db.Model(model).Where(where).Count(&count).Error)
		if count != want {
			t.Fatalf("%T count=%d want=%d", model, count, want)
		}
	}
	assertCount(&models.MetadataJob{}, "bookmark_id = '"+b.ID.String()+"'", 1)
	assertCount(&models.BookmarkTag{}, "bookmark_id = '"+b.ID.String()+"'", 2)
	f := list()
	f.Inbox = true
	_, p, e := s.ListBookmarks(ctx, owner, f)
	must(t, e)
	if p.Total != 0 {
		t.Fatal("assigned bookmark in Inbox")
	}
	originalTitle := "Original"
	_, e = s.PatchBookmark(ctx, owner, b.ID.String(), dto.PatchBookmark{Title: dto.OptionalString{Set: true, Value: &originalTitle}})
	must(t, e)
	invalidTags := []string{foreignTag.ID.String()}
	validBuckets := []string{bucketB.ID.String()}
	badTitle := "Should roll back"
	_, e = s.PatchBookmark(ctx, owner, b.ID.String(), dto.PatchBookmark{Title: dto.OptionalString{Set: true, Value: &badTitle}, BucketIDs: &validBuckets, TagIDs: &invalidTags})
	if !errors.Is(e, repositories.ErrNotFound) {
		t.Fatal("foreign assignment", e)
	}
	got, e := s.Bookmark(ctx, owner, b.ID.String())
	must(t, e)
	if got.Title == nil || *got.Title != originalTitle {
		t.Fatal("metadata changed on failed assignment")
	}
	assertCount(&models.BucketItem{}, "bucket_id = '"+bucketA.ID.String()+"'", 1)
	assertCount(&models.BucketItem{}, "bucket_id = '"+bucketB.ID.String()+"'", 0)
	assertCount(&models.BookmarkTag{}, "bookmark_id = '"+b.ID.String()+"'", 2)
	validTags := []string{tagB.ID.String()}
	for i := 0; i < 2; i++ {
		_, e = s.PatchBookmark(ctx, owner, b.ID.String(), dto.PatchBookmark{BucketIDs: &validBuckets, TagIDs: &validTags})
		must(t, e)
	}
	assertCount(&models.BucketItem{}, "bookmark_id = '"+b.ID.String()+"'", 1)
	assertCount(&models.BookmarkTag{}, "bookmark_id = '"+b.ID.String()+"'", 1)
	// Force a relationship INSERT failure after both bookmark and job INSERTs.
	must(t, db.Exec("ALTER TABLE bookmark_tags ADD CONSTRAINT test_reject_tag CHECK (tag_id <> '"+tagA.ID.String()+"')").Error)
	_, e = s.CreateBookmark(ctx, owner, dto.CreateBookmark{URL: "https://example.com/rollback", BucketID: strptr(bucketA.ID.String()), TagIDs: []string{tagA.ID.String()}})
	if e == nil {
		t.Fatal("forced assignment failure succeeded")
	}
	assertCount(&models.Bookmark{}, "url = 'https://example.com/rollback'", 0)
	assertCount(&models.MetadataJob{}, "true", 1)
	// Also roll back earlier metadata and bucket changes when a tag INSERT fails.
	aBucket := []string{bucketA.ID.String()}
	aTag := []string{tagA.ID.String()}
	_, e = s.PatchBookmark(ctx, owner, b.ID.String(), dto.PatchBookmark{Title: dto.OptionalString{Set: true, Value: &badTitle}, BucketIDs: &aBucket, TagIDs: &aTag})
	if e == nil {
		t.Fatal("forced update failure succeeded")
	}
	got, e = s.Bookmark(ctx, owner, b.ID.String())
	must(t, e)
	if *got.Title != originalTitle {
		t.Fatal("metadata rollback failed")
	}
	assertCount(&models.BucketItem{}, "bucket_id = '"+bucketB.ID.String()+"'", 1)
	assertCount(&models.BookmarkTag{}, "tag_id = '"+tagB.ID.String()+"'", 1)
	empty := []string{}
	_, e = s.PatchBookmark(ctx, owner, b.ID.String(), dto.PatchBookmark{BucketIDs: &empty, TagIDs: &empty})
	must(t, e)
	_, p, e = s.ListBookmarks(ctx, owner, f)
	must(t, e)
	if p.Total != 1 {
		t.Fatal("cleared collection not in Inbox")
	}
	// Omitting relationships must preserve them, and a default save needs no collection.
	plain := create(t, s, owner, "https://example.com/default-inbox")
	f = list()
	f.Inbox = true
	rows, p, e := s.ListBookmarks(ctx, owner, f)
	must(t, e)
	if p.Total != 2 || len(rows) != 2 || plain.MetadataStatus != "pending" {
		t.Fatal("default Inbox or metadata enqueue changed")
	}
}
