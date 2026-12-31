package dto

import "encoding/json"

// OptionalString distinguishes omitted fields from explicit null or empty strings.
type OptionalString struct {
	Set   bool
	Value *string
}

func (s *OptionalString) UnmarshalJSON(b []byte) error {
	s.Set = true
	return json.Unmarshal(b, &s.Value)
}

type CreateBookmark struct {
	URL         string         `json:"url"`
	BucketID    *string        `json:"bucket_id"`
	TagIDs      []string       `json:"tag_ids"`
	Title       OptionalString `json:"title"`
	Description OptionalString `json:"description"`
}
type PatchBookmark struct {
	TagIDs      *[]string      `json:"tag_ids"`
	BucketIDs   *[]string      `json:"bucket_ids"`
	Title       OptionalString `json:"title"`
	Description OptionalString `json:"description"`
}
type Name struct {
	Name string `json:"name"`
}
type BookmarkIDs struct {
	BookmarkIDs []string `json:"bookmark_ids"`
}
type List struct {
	Search string
	Bucket string
	Tag    string
	Inbox  bool
	Status string
	Sort   string
	Page   int
	Limit  int
}
type Page struct {
	Page  int   `json:"page"`
	Limit int   `json:"limit"`
	Total int64 `json:"total"`
}
