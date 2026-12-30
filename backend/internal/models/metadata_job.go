package models

import (
	"github.com/google/uuid"
	"time"
)

type MetadataJob struct {
	ID            uuid.UUID `gorm:"type:uuid;primaryKey;default:gen_random_uuid()"`
	BookmarkID    uuid.UUID
	Status        string
	Attempts      int
	NextAttemptAt time.Time
	LockedAt      *time.Time
	LockToken     *uuid.UUID
	LastError     *string
	CreatedAt     time.Time
	UpdatedAt     time.Time
}
