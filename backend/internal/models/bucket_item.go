package models

import (
	"github.com/google/uuid"
	"time"
)

type BucketItem struct {
	BucketID   uuid.UUID `json:"bucket_id" gorm:"type:uuid;primaryKey"`
	BookmarkID uuid.UUID `json:"bookmark_id" gorm:"type:uuid;primaryKey"`
	UserID     string    `json:"-"`
	Position   int       `json:"position"`
	AddedAt    time.Time `json:"added_at" gorm:"autoCreateTime"`
}
