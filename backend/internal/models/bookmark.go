package models

import (
	"github.com/google/uuid"
	"time"
)

type Bookmark struct {
	ID                        uuid.UUID  `json:"id" gorm:"type:uuid;primaryKey;default:gen_random_uuid()"`
	UserID                    string     `json:"-"`
	URL                       string     `json:"url"`
	NormalizedURL             string     `json:"normalized_url"`
	Title                     *string    `json:"title"`
	Description               *string    `json:"description"`
	ThumbnailURL              *string    `json:"thumbnail_url"`
	MetadataStatus            string     `json:"metadata_status"`
	TitleManuallyEdited       bool       `json:"title_manually_edited"`
	DescriptionManuallyEdited bool       `json:"description_manually_edited"`
	MetadataFetchedAt         *time.Time `json:"metadata_fetched_at"`
	SearchVector              string     `json:"-" gorm:"->"`
	CreatedAt                 time.Time  `json:"created_at"`
	UpdatedAt                 time.Time  `json:"updated_at"`
}
