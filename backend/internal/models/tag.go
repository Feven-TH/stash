package models

import (
    "time"

    "github.com/google/uuid"
)

type Tag struct {
    ID uuid.UUID `gorm:"type:uuid;primaryKey;default:gen_random_uuid()"`

    UserID string `gorm:"type:text;not null;uniqueIndex:idx_user_tag"`

    Name string `gorm:"not null;uniqueIndex:idx_user_tag"`

    CreatedAt time.Time
    UpdatedAt time.Time
}
