package models

import "github.com/google/uuid"

type BookmarkTag struct {
    BookmarkID uuid.UUID `gorm:"type:uuid;primaryKey"`
    TagID      uuid.UUID `gorm:"type:uuid;primaryKey"`

    Bookmark Bookmark `gorm:"foreignKey:BookmarkID;constraint:OnDelete:CASCADE"`

    Tag Tag `gorm:"foreignKey:TagID;constraint:OnDelete:CASCADE"`
}
