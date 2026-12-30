package models

import (
    "time"

    "github.com/google/uuid"
)

type BucketItem struct {
    BucketID   uuid.UUID `gorm:"type:uuid;primaryKey"`
    BookmarkID uuid.UUID `gorm:"type:uuid;primaryKey"`

    Position int `gorm:"not null"`
    AddedAt  time.Time `gorm:"autoCreateTime"`

    Bucket Bucket `gorm:"foreignKey:BucketID;constraint:OnDelete:CASCADE"`

    Bookmark Bookmark `gorm:"foreignKey:BookmarkID;constraint:OnDelete:CASCADE"`
}
