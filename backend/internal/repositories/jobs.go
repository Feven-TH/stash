package repositories

import (
	"context"
	"github.com/google/uuid"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
	"stash/backend/internal/metadata"
	"stash/backend/internal/models"
	"time"
)

type ClaimedJob struct {
	models.MetadataJob
	URL string
}

func (r *Repository) Refresh(ctx context.Context, user, id string) error {
	// The ownership lookup precedes queue locking; no lock is held by this read.
	b, e := r.Bookmark(ctx, user, id)
	if e != nil {
		return e
	}
	return classify(r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		// Older bookmarks may predate jobs (migration 3 backfills only pending rows).
		inserted := tx.Exec("INSERT INTO metadata_jobs (bookmark_id) VALUES (?) ON CONFLICT (bookmark_id) DO NOTHING", b.ID)
		if inserted.Error != nil {
			return inserted.Error
		}
		var job models.MetadataJob
		if e := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Where("bookmark_id = ?", b.ID).First(&job).Error; e != nil {
			return e
		}
		if job.Status == "pending" || job.Status == "processing" {
			if inserted.RowsAffected > 0 {
				return tx.Model(&models.Bookmark{}).Where("id = ? AND user_id = ?", id, user).Update("metadata_status", "pending").Error
			}
			return nil
		}
		if e := tx.Model(&job).Updates(map[string]any{"status": "pending", "attempts": 0, "next_attempt_at": time.Now(), "locked_at": nil, "lock_token": nil, "last_error": nil}).Error; e != nil {
			return e
		}
		res := tx.Model(&models.Bookmark{}).Where("id = ? AND user_id = ?", id, user).Update("metadata_status", "pending")
		if res.Error != nil {
			return res.Error
		}
		if res.RowsAffected == 0 {
			return ErrNotFound
		}
		return nil
	}))
}
func (r *Repository) Claim(ctx context.Context, lease time.Duration) (*ClaimedJob, error) {
	var claimed *ClaimedJob
	err := r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var j models.MetadataJob
		res := tx.Raw(`SELECT * FROM metadata_jobs WHERE (status = 'pending' AND next_attempt_at <= NOW())
 OR (status = 'processing' AND locked_at < NOW() - (? * INTERVAL '1 second'))
 ORDER BY next_attempt_at, id FOR UPDATE SKIP LOCKED LIMIT 1`, lease.Seconds()).Scan(&j)
		if res.Error != nil {
			return res.Error
		}
		if res.RowsAffected == 0 {
			return nil
		}
		if j.Attempts >= 4 {
			if e := tx.Model(&j).Updates(map[string]any{"status": "failed", "locked_at": nil, "lock_token": nil, "last_error": "processing lease expired after final attempt"}).Error; e != nil {
				return e
			}
			return tx.Model(&models.Bookmark{}).Where("id = ?", j.BookmarkID).Update("metadata_status", "failed").Error
		}
		token := uuid.New()
		now := time.Now()
		j.Attempts++
		j.Status = "processing"
		j.LockToken = &token
		j.LockedAt = &now
		if e := tx.Model(&j).Updates(map[string]any{"status": j.Status, "attempts": j.Attempts, "lock_token": token, "locked_at": now}).Error; e != nil {
			return e
		}
		var b models.Bookmark
		if e := tx.Model(&models.Bookmark{}).Where("id = ?", j.BookmarkID).Update("metadata_status", "processing").Error; e != nil {
			return e
		}
		if e := tx.First(&b, "id = ?", j.BookmarkID).Error; e != nil {
			return e
		}
		claimed = &ClaimedJob{MetadataJob: j, URL: b.URL}
		return nil
	})
	return claimed, err
}
func RetryDelay(attempt int) time.Duration {
	if attempt < 1 {
		attempt = 1
	}
	if attempt > 4 {
		attempt = 4
	}
	return time.Duration(1<<uint(attempt-1)) * 5 * time.Second
}
func (r *Repository) Finish(ctx context.Context, job *ClaimedJob, result metadata.Result, fetchErr error) error {
	return r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var current models.MetadataJob
		res := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Where("id = ? AND status = 'processing' AND lock_token = ?", job.ID, job.LockToken).Limit(1).Find(&current)
		if res.Error != nil {
			return res.Error
		}
		if res.RowsAffected == 0 {
			return nil
		} // Deleted or superseded lease.
		state := "completed"
		patch := map[string]any{"locked_at": nil, "lock_token": nil, "last_error": nil}
		if fetchErr != nil {
			state = "failed"
			if current.Attempts < 4 {
				state = "pending"
				patch["next_attempt_at"] = time.Now().Add(RetryDelay(current.Attempts))
			}
			// Store a fixed diagnostic rather than arbitrary transport errors containing URLs.
			patch["last_error"] = "metadata extraction failed"
		}
		patch["status"] = state
		if e := tx.Model(&current).Updates(patch).Error; e != nil {
			return e
		}
		bpatch := map[string]any{"metadata_status": state}
		if fetchErr == nil {
			bpatch["title"] = gorm.Expr("CASE WHEN title_manually_edited THEN title ELSE ? END", result.Title)
			bpatch["description"] = gorm.Expr("CASE WHEN description_manually_edited THEN description ELSE ? END", result.Description)
			bpatch["thumbnail_url"] = result.ThumbnailURL
			bpatch["metadata_fetched_at"] = time.Now()
		}
		return tx.Model(&models.Bookmark{}).Where("id = ?", job.BookmarkID).Updates(bpatch).Error
	})
}
