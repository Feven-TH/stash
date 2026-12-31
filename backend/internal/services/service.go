package services

import (
	"context"
	"fmt"
	"github.com/google/uuid"
	"stash/backend/internal/dto"
	"stash/backend/internal/metadata"
	"stash/backend/internal/models"
	"stash/backend/internal/repositories"
	"strings"
	"unicode/utf8"
)

type Service struct{ repo *repositories.Repository }

func New(r *repositories.Repository) *Service { return &Service{repo: r} }
func invalid(message string) error            { return fmt.Errorf("%w: %s", repositories.ErrInvalid, message) }
func ID(id string) error {
	v, e := uuid.Parse(id)
	if e != nil || v == uuid.Nil {
		return invalid("invalid resource ID")
	}
	return nil
}
func validateText(v dto.OptionalString, max int) error {
	if v.Value != nil && (!utf8.ValidString(*v.Value) || utf8.RuneCountInString(*v.Value) > max || strings.ContainsRune(*v.Value, 0)) {
		return invalid("text is invalid or too long")
	}
	return nil
}
func (s *Service) CreateBookmark(ctx context.Context, u string, input dto.CreateBookmark) (models.Bookmark, error) {
	normalized, e := metadata.Normalize(input.URL)
	if e != nil {
		return models.Bookmark{}, invalid(e.Error())
	}
	if e = validateText(input.Title, 2000); e != nil {
		return models.Bookmark{}, e
	}
	if e = validateText(input.Description, 10000); e != nil {
		return models.Bookmark{}, e
	}
	b := models.Bookmark{UserID: u, URL: strings.TrimSpace(input.URL), NormalizedURL: normalized, Title: input.Title.Value, Description: input.Description.Value, TitleManuallyEdited: input.Title.Set, DescriptionManuallyEdited: input.Description.Set, MetadataStatus: "pending"}
	var buckets []string
	if input.BucketID != nil {
		buckets = []string{*input.BucketID}
	}
	if e = relationshipIDs(buckets, input.TagIDs); e != nil {
		return models.Bookmark{}, e
	}
	e = s.repo.CreateBookmarkWithAssignments(ctx, &b, buckets, input.TagIDs)
	return b, e
}
func (s *Service) Bookmark(ctx context.Context, u, id string) (models.Bookmark, error) {
	return s.repo.Bookmark(ctx, u, id)
}
func (s *Service) PatchBookmark(ctx context.Context, u, id string, in dto.PatchBookmark) (models.Bookmark, error) {
	if !in.Title.Set && !in.Description.Set && in.TagIDs == nil && in.BucketIDs == nil {
		return models.Bookmark{}, invalid("provide title, description, tag_ids or bucket_ids")
	}
	if e := validateText(in.Title, 2000); e != nil {
		return models.Bookmark{}, e
	}
	if e := validateText(in.Description, 10000); e != nil {
		return models.Bookmark{}, e
	}
	patch := map[string]any{}
	if in.Title.Set {
		patch["title"] = in.Title.Value
		patch["title_manually_edited"] = true
	}
	if in.Description.Set {
		patch["description"] = in.Description.Value
		patch["description_manually_edited"] = true
	}
	for _, ids := range []*[]string{in.TagIDs, in.BucketIDs} {
		if ids != nil {
			if e := relationshipIDs(*ids); e != nil {
				return models.Bookmark{}, e
			}
		}
	}
	return s.repo.PatchBookmarkWithAssignments(ctx, u, id, patch, in.BucketIDs, in.TagIDs)
}
func (s *Service) DeleteBookmark(ctx context.Context, u, id string) error {
	return s.repo.DeleteBookmark(ctx, u, id)
}
func (s *Service) Refresh(ctx context.Context, u, id string) error { return s.repo.Refresh(ctx, u, id) }
func (s *Service) ListBookmarks(ctx context.Context, u string, f dto.List) ([]models.Bookmark, dto.Page, error) {
	p := dto.Page{Page: f.Page, Limit: f.Limit}
	if f.Page < 1 || f.Page > 1000000 || f.Limit < 1 || f.Limit > 100 {
		return nil, p, invalid("page must be 1..1000000 and limit 1..100")
	}
	if len(f.Search) > 1000 || strings.ContainsRune(f.Search, 0) {
		return nil, p, invalid("search is invalid or too long")
	}
	switch f.Sort {
	case "created_desc", "created_asc", "updated_desc", "title_asc":
	case "position":
		if f.Bucket == "" {
			return nil, p, invalid("position sort requires bucket_id")
		}
	default:
		return nil, p, invalid("invalid sort")
	}
	switch f.Status {
	case "", "pending", "processing", "completed", "failed":
	default:
		return nil, p, invalid("invalid metadata_status")
	}
	for kind, id := range map[string]string{"buckets": f.Bucket, "tags": f.Tag} {
		if id != "" {
			if e := ID(id); e != nil {
				return nil, p, e
			}
			if _, e := s.repo.Named(ctx, u, kind, id); e != nil {
				return nil, p, e
			}
		}
	}
	rows, n, e := s.repo.ListBookmarks(ctx, u, f)
	p.Total = n
	return rows, p, e
}
func nameValue(name string) (string, error) {
	name = strings.TrimSpace(name)
	if name == "" || !utf8.ValidString(name) || utf8.RuneCountInString(name) > 200 || strings.ContainsRune(name, 0) {
		return "", invalid("name must contain 1..200 characters")
	}
	return name, nil
}
func (s *Service) ListNamed(ctx context.Context, u, kind string) (any, error) {
	return s.repo.ListNamed(ctx, u, kind)
}
func (s *Service) Named(ctx context.Context, u, kind, id string) (any, error) {
	return s.repo.Named(ctx, u, kind, id)
}
func (s *Service) CreateNamed(ctx context.Context, u, kind, name string) (any, error) {
	n, e := nameValue(name)
	if e != nil {
		return nil, e
	}
	return s.repo.CreateNamed(ctx, u, kind, n)
}
func (s *Service) PatchNamed(ctx context.Context, u, kind, id, name string) (any, error) {
	n, e := nameValue(name)
	if e != nil {
		return nil, e
	}
	return s.repo.PatchNamed(ctx, u, kind, id, n)
}
func (s *Service) DeleteNamed(ctx context.Context, u, kind, id string) error {
	return s.repo.DeleteNamed(ctx, u, kind, id)
}
func (s *Service) BucketItems(ctx context.Context, u, bucket string, raw []string, order bool) error {
	if len(raw) > 1000 || (!order && len(raw) == 0) {
		return invalid("provide 1..1000 bookmark IDs")
	}
	ids := make([]uuid.UUID, 0, len(raw))
	seen := map[uuid.UUID]bool{}
	for _, id := range raw {
		if e := ID(id); e != nil {
			return e
		}
		v, _ := uuid.Parse(id)
		if seen[v] {
			return invalid("duplicate bookmark ID")
		}
		seen[v] = true
		ids = append(ids, v)
	}
	return s.repo.BucketItems(ctx, u, bucket, ids, order)
}
func (s *Service) RemoveBucketItem(ctx context.Context, u, bucket, bookmark string) error {
	return s.repo.RemoveBucketItem(ctx, u, bucket, bookmark)
}
func (s *Service) BookmarkTag(ctx context.Context, u, bookmark, tag string, add bool) error {
	return s.repo.BookmarkTag(ctx, u, bookmark, tag, add)
}

// Validate before opening a transaction; ownership is checked again inside it.
func relationshipIDs(groups ...[]string) error {
	for _, ids := range groups {
		if len(ids) > 1000 {
			return invalid("at most 1000 relationship IDs are allowed")
		}
		seen := map[uuid.UUID]bool{}
		for _, id := range ids {
			if e := ID(id); e != nil {
				return e
			}
			parsed, _ := uuid.Parse(id)
			if seen[parsed] {
				return invalid("duplicate relationship ID")
			}
			seen[parsed] = true
		}
	}
	return nil
}
