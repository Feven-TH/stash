package models

import (
    "time"

    "github.com/google/uuid"
)

type Bucket struct {
    ID uuid.UUID `gorm:"type:uuid;primaryKey;default:gen_random_uuid()"`

    UserID string `gorm:"type:text;not null;uniqueIndex:idx_user_bucket"`

    Name string `gorm:"not null;uniqueIndex:idx_user_bucket"`

    CreatedAt time.Time
    UpdatedAt time.Time
}
