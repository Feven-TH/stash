package models

import "github.com/google/uuid"

type BookmarkTag struct {
	BookmarkID uuid.UUID `json:"bookmark_id" gorm:"type:uuid;primaryKey"`
	TagID      uuid.UUID `json:"tag_id" gorm:"type:uuid;primaryKey"`
	UserID     string    `json:"-"`
}
