package repositories

import (
	"context"
	"errors"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgconn"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
	"stash/backend/internal/dto"
	"stash/backend/internal/models"
	"time"
)

var (
	ErrNotFound = errors.New("resource not found")
	ErrConflict = errors.New("resource already exists")
	ErrInvalid  = errors.New("invalid request")
)

type Repository struct{ db *gorm.DB }

func New(db *gorm.DB) *Repository { return &Repository{db: db} }
func classify(err error) error {
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return ErrNotFound
	}
	var pg *pgconn.PgError
	if errors.As(err, &pg) {
		switch pg.Code {
		case "23505":
			return ErrConflict
		case "23503":
			return ErrNotFound
		case "23514", "22001":
			return ErrInvalid
		}
	}
	return err
}
func (r *Repository) CreateBookmark(ctx context.Context, b *models.Bookmark) error {
	return classify(r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if e := tx.Create(b).Error; e != nil {
			return e
		}
		return tx.Create(&models.MetadataJob{BookmarkID: b.ID, Status: "pending", NextAttemptAt: time.Now()}).Error
	}))
}
func (r *Repository) Bookmark(ctx context.Context, user, id string) (models.Bookmark, error) {
	var b models.Bookmark
	e := r.db.WithContext(ctx).Where("user_id = ? AND id = ?", user, id).First(&b).Error
	return b, classify(e)
}
func (r *Repository) PatchBookmark(ctx context.Context, user, id string, patch map[string]any) (models.Bookmark, error) {
	var b models.Bookmark
	err := r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if e := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Where("user_id = ? AND id = ?", user, id).First(&b).Error; e != nil {
			return e
		}
		if e := tx.Model(&b).Updates(patch).Error; e != nil {
			return e
		}
		return tx.First(&b, "id = ?", b.ID).Error
	})
	return b, classify(err)
}
func (r *Repository) DeleteBookmark(ctx context.Context, user, id string) error {
	return classify(r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		// Lock the job before the bookmark, matching claim/finish/refresh lock order.
		var job models.MetadataJob
		if e := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Where("bookmark_id = ? AND EXISTS (SELECT 1 FROM bookmarks b WHERE b.id = metadata_jobs.bookmark_id AND b.user_id = ?)", id, user).Limit(1).Find(&job).Error; e != nil {
			return e
		}
		res := tx.Where("user_id = ? AND id = ?", user, id).Delete(&models.Bookmark{})
		if res.Error != nil {
			return res.Error
		}
		if res.RowsAffected == 0 {
			return ErrNotFound
		}
		return nil
	}))
}
func (r *Repository) ListBookmarks(ctx context.Context, user string, f dto.List) ([]models.Bookmark, int64, error) {
	q := r.db.WithContext(ctx).Model(&models.Bookmark{}).Where("bookmarks.user_id = ?", user)
	if f.Bucket != "" {
		q = q.Where("EXISTS (SELECT 1 FROM bucket_items bi WHERE bi.bookmark_id = bookmarks.id AND bi.bucket_id = ? AND bi.user_id = ?)", f.Bucket, user)
	}
	if f.Tag != "" {
		q = q.Where("EXISTS (SELECT 1 FROM bookmark_tags bt WHERE bt.bookmark_id = bookmarks.id AND bt.tag_id = ? AND bt.user_id = ?)", f.Tag, user)
	}
	if f.Inbox {
		q = q.Where("NOT EXISTS (SELECT 1 FROM bucket_items bi WHERE bi.bookmark_id = bookmarks.id AND bi.user_id = ?)", user)
	}
	if f.Status != "" {
		q = q.Where("bookmarks.metadata_status = ?", f.Status)
	}
	if f.Search != "" {
		q = q.Where(`(bookmarks.search_vector @@ plainto_tsquery('simple', ?) OR EXISTS (
 SELECT 1 FROM bookmark_tags bt JOIN tags t ON t.id = bt.tag_id AND t.user_id = bt.user_id
 WHERE bt.bookmark_id = bookmarks.id AND bt.user_id = ? AND to_tsvector('simple', t.name) @@ plainto_tsquery('simple', ?)))`, f.Search, user, f.Search)
	}
	var total int64
	if e := q.Count(&total).Error; e != nil {
		return nil, 0, e
	}
	order := map[string]string{"created_desc": "bookmarks.created_at DESC, bookmarks.id DESC", "created_asc": "bookmarks.created_at ASC, bookmarks.id ASC", "updated_desc": "bookmarks.updated_at DESC, bookmarks.id DESC", "title_asc": "bookmarks.title ASC NULLS LAST, bookmarks.id ASC"}[f.Sort]
	if f.Sort == "position" {
		q = q.Joins("JOIN bucket_items ordering ON ordering.bookmark_id = bookmarks.id AND ordering.bucket_id = ? AND ordering.user_id = ?", f.Bucket, user)
		order = "ordering.position ASC, bookmarks.id ASC"
	}
	var rows = []models.Bookmark{}
	e := q.Select("bookmarks.*").Order(order).Offset((f.Page - 1) * f.Limit).Limit(f.Limit).Find(&rows).Error
	return rows, total, classify(e)
}
func entity(kind string) any {
	if kind == "buckets" {
		return &models.Bucket{}
	}
	return &models.Tag{}
}
func (r *Repository) ListNamed(ctx context.Context, user, kind string) (any, error) {
	q := r.db.WithContext(ctx).Where("user_id = ?", user).Order("name ASC, id ASC")
	if kind == "buckets" {
		rows := []models.Bucket{}
		e := q.Find(&rows).Error
		return rows, e
	}
	rows := []models.Tag{}
	e := q.Find(&rows).Error
	return rows, e
}
func (r *Repository) Named(ctx context.Context, user, kind, id string) (any, error) {
	v := entity(kind)
	e := r.db.WithContext(ctx).Where("user_id = ? AND id = ?", user, id).First(v).Error
	return v, classify(e)
}
func (r *Repository) CreateNamed(ctx context.Context, user, kind, name string) (any, error) {
	var v any
	if kind == "buckets" {
		v = &models.Bucket{UserID: user, Name: name}
	} else {
		v = &models.Tag{UserID: user, Name: name}
	}
	e := r.db.WithContext(ctx).Create(v).Error
	return v, classify(e)
}
func (r *Repository) PatchNamed(ctx context.Context, user, kind, id, name string) (any, error) {
	var v any
	e := r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		v = entity(kind)
		if e := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Where("user_id = ? AND id = ?", user, id).First(v).Error; e != nil {
			return e
		}
		return tx.Model(v).Update("name", name).Error
	})
	return v, classify(e)
}
func (r *Repository) DeleteNamed(ctx context.Context, user, kind, id string) error {
	res := r.db.WithContext(ctx).Where("user_id = ? AND id = ?", user, id).Delete(entity(kind))
	if res.Error != nil {
		return classify(res.Error)
	}
	if res.RowsAffected == 0 {
		return ErrNotFound
	}
	return nil
}
func (r *Repository) BucketItems(ctx context.Context, user, bucket string, ids []uuid.UUID, order bool) error {
	return classify(r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var b models.Bucket
		if e := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Where("user_id = ? AND id = ?", user, bucket).First(&b).Error; e != nil {
			return e
		}
		if order {
			var items []models.BucketItem
			if e := tx.Where("user_id = ? AND bucket_id = ?", user, bucket).Find(&items).Error; e != nil {
				return e
			}
			if len(items) != len(ids) {
				return ErrInvalid
			}
			existing := map[uuid.UUID]bool{}
			for _, i := range items {
				existing[i.BookmarkID] = true
			}
			for _, id := range ids {
				if !existing[id] {
					return ErrInvalid
				}
			}
			for pos, id := range ids {
				if e := tx.Model(&models.BucketItem{}).Where("user_id = ? AND bucket_id = ? AND bookmark_id = ?", user, bucket, id).Update("position", pos).Error; e != nil {
					return e
				}
			}
			return nil
		}
		var count int64
		if e := tx.Model(&models.Bookmark{}).Where("user_id = ? AND id IN ?", user, ids).Count(&count).Error; e != nil {
			return e
		}
		if int(count) != len(ids) {
			return ErrNotFound
		}
		var max int
		if e := tx.Model(&models.BucketItem{}).Select("COALESCE(MAX(position), -1)").Where("user_id = ? AND bucket_id = ?", user, bucket).Scan(&max).Error; e != nil {
			return e
		}
		for i, id := range ids {
			item := models.BucketItem{UserID: user, BucketID: b.ID, BookmarkID: id, Position: max + i + 1}
			if e := tx.Clauses(clause.OnConflict{DoNothing: true}).Create(&item).Error; e != nil {
				return e
			}
		}
		return nil
	}))
}
func (r *Repository) RemoveBucketItem(ctx context.Context, user, bucket, bookmark string) error {
	return classify(r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var b models.Bucket
		if e := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Where("user_id = ? AND id = ?", user, bucket).First(&b).Error; e != nil {
			return e
		}
		var n int64
		if e := tx.Model(&models.Bookmark{}).Where("user_id = ? AND id = ?", user, bookmark).Count(&n).Error; e != nil {
			return e
		}
		if n == 0 {
			return ErrNotFound
		}
		return tx.Where("user_id = ? AND bucket_id = ? AND bookmark_id = ?", user, bucket, bookmark).Delete(&models.BucketItem{}).Error
	}))
}
func (r *Repository) BookmarkTag(ctx context.Context, user, bookmark, tag string, add bool) error {
	return classify(r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var b models.Bookmark
		if e := tx.Where("user_id = ? AND id = ?", user, bookmark).First(&b).Error; e != nil {
			return e
		}
		var t models.Tag
		if e := tx.Where("user_id = ? AND id = ?", user, tag).First(&t).Error; e != nil {
			return e
		}
		rel := models.BookmarkTag{UserID: user, BookmarkID: b.ID, TagID: t.ID}
		if add {
			return tx.Clauses(clause.OnConflict{DoNothing: true}).Create(&rel).Error
		}
		return tx.Where("user_id = ? AND bookmark_id = ? AND tag_id = ?", user, bookmark, tag).Delete(&models.BookmarkTag{}).Error
	}))
}
