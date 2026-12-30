package models

import (
    "time"

    "github.com/google/uuid"
)

type Bookmark struct {
    ID uuid.UUID `gorm:"type:uuid;primaryKey;default:gen_random_uuid()"`

    UserID string `gorm:"type:text;not null;uniqueIndex:idx_user_url"`

    URL           string `gorm:"type:text;not null"`
    NormalizedURL string `gorm:"type:text;not null;uniqueIndex:idx_user_url"`

    Title        string `gorm:"type:text"`
    Description  string `gorm:"type:text"`
    ThumbnailURL string `gorm:"type:text"`

    MetadataStatus string `gorm:"not null;default:pending"`

    CreatedAt time.Time
    UpdatedAt time.Time
}
