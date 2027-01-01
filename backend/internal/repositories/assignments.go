package repositories

import (
	"context"
	"time"

	"github.com/google/uuid"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
	"stash/backend/internal/models"
)

// Lock selected buckets before the bookmark, matching BucketItems' lock order.
// Sorted locks prevent competing multi-bucket assignments acquiring them in reverse.
func lockAssignments(tx *gorm.DB, user string, buckets, tags []string) error {
	if len(buckets) > 0 {
		var rows []models.Bucket
		if e := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Where("user_id = ? AND id IN ?", user, buckets).Order("id").Find(&rows).Error; e != nil {
			return e
		}
		if len(rows) != len(buckets) {
			return ErrNotFound
		}
	}
	if len(tags) > 0 {
		var rows []models.Tag
		// Hold shared row locks until commit, preventing deletion during validation.
		if e := tx.Clauses(clause.Locking{Strength: "KEY SHARE"}).Where("user_id = ? AND id IN ?", user, tags).Order("id").Find(&rows).Error; e != nil {
			return e
		}
		if len(rows) != len(tags) {
			return ErrNotFound
		}
	}
	return nil
}

func assignBookmark(tx *gorm.DB, b models.Bookmark, buckets, tags *[]string) error {
	if buckets != nil {
		query := tx.Where("user_id = ? AND bookmark_id = ?", b.UserID, b.ID)
		if len(*buckets) > 0 {
			query = query.Where("bucket_id NOT IN ?", *buckets)
		}
		if e := query.Delete(&models.BucketItem{}).Error; e != nil {
			return e
		}
		for _, raw := range *buckets {
			id := uuid.MustParse(raw)
			var max int
			if e := tx.Model(&models.BucketItem{}).Select("COALESCE(MAX(position), -1)").Where("user_id = ? AND bucket_id = ?", b.UserID, id).Scan(&max).Error; e != nil {
				return e
			}
			// Existing memberships retain their manual position.
			item := models.BucketItem{UserID: b.UserID, BookmarkID: b.ID, BucketID: id, Position: max + 1}
			if e := tx.Clauses(clause.OnConflict{DoNothing: true}).Create(&item).Error; e != nil {
				return e
			}
		}
	}
	if tags != nil {
		if e := tx.Where("user_id = ? AND bookmark_id = ?", b.UserID, b.ID).Delete(&models.BookmarkTag{}).Error; e != nil {
			return e
		}
		for _, raw := range *tags {
			item := models.BookmarkTag{UserID: b.UserID, BookmarkID: b.ID, TagID: uuid.MustParse(raw)}
			if e := tx.Create(&item).Error; e != nil {
				return e
			}
		}
	}
	return nil
}

func (r *Repository) CreateBookmarkWithAssignments(ctx context.Context, b *models.Bookmark, buckets, tags []string) error {
	return classify(r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if e := lockAssignments(tx, b.UserID, buckets, tags); e != nil {
			return e
		}
		if e := tx.Create(b).Error; e != nil {
			return e
		}
		if e := tx.Create(&models.MetadataJob{BookmarkID: b.ID, Status: "pending", NextAttemptAt: time.Now()}).Error; e != nil {
			return e
		}
		return assignBookmark(tx, *b, &buckets, &tags)
	}))
}

func (r *Repository) PatchBookmarkWithAssignments(ctx context.Context, user, id string, patch map[string]any, buckets, tags *[]string) (models.Bookmark, error) {
	var b models.Bookmark
	err := r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var selectedBuckets, selectedTags []string
		if buckets != nil {
			selectedBuckets = *buckets
		}
		if tags != nil {
			selectedTags = *tags
		}
		if e := lockAssignments(tx, user, selectedBuckets, selectedTags); e != nil {
			return e
		}
		if e := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Where("user_id = ? AND id = ?", user, id).First(&b).Error; e != nil {
			return e
		}
		if len(patch) > 0 {
			if e := tx.Model(&b).Updates(patch).Error; e != nil {
				return e
			}
		}
		if e := assignBookmark(tx, b, buckets, tags); e != nil {
			return e
		}
		return tx.First(&b, "id = ?", b.ID).Error
	})
	return b, classify(err)
}
