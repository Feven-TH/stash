package handlers

import (
	"encoding/json"
	"errors"
	"github.com/gin-gonic/gin"
	"io"
	"log/slog"
	"net/http"
	"stash/backend/internal/dto"
	"stash/backend/internal/repositories"
	"stash/backend/internal/services"
	"strconv"
)

type Handler struct{ service *services.Service }

func New(s *services.Service) *Handler { return &Handler{service: s} }
func fail(c *gin.Context, err error) {
	status, code, message := 500, "internal_error", "request could not be completed"
	switch {
	case errors.Is(err, repositories.ErrNotFound):
		status, code, message = 404, "not_found", "resource not found"
	case errors.Is(err, repositories.ErrConflict):
		status, code, message = 409, "conflict", "resource already exists"
	case errors.Is(err, repositories.ErrInvalid):
		status, code, message = 400, "invalid_request", err.Error()
	default:
		slog.Error("API operation failed")
	}
	c.AbortWithStatusJSON(status, gin.H{"error": gin.H{"code": code, "message": message}})
}
func decode(c *gin.Context, v any) bool {
	if ct := c.ContentType(); ct != "application/json" {
		c.AbortWithStatusJSON(415, gin.H{"error": gin.H{"code": "unsupported_media_type", "message": "Content-Type must be application/json"}})
		return false
	}
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 64<<10)
	d := json.NewDecoder(c.Request.Body)
	d.DisallowUnknownFields()
	if e := d.Decode(v); e != nil {
		fail(c, repositories.ErrInvalid)
		return false
	}
	if e := d.Decode(&struct{}{}); e != io.EOF {
		fail(c, repositories.ErrInvalid)
		return false
	}
	return true
}
func validIDs(c *gin.Context, keys ...string) bool {
	for _, k := range keys {
		if e := services.ID(c.Param(k)); e != nil {
			fail(c, e)
			return false
		}
	}
	return true
}
func user(c *gin.Context) string             { return c.GetString("user_id") }
func data(c *gin.Context, status int, v any) { c.JSON(status, gin.H{"data": v}) }
func (h *Handler) CreateBookmark(c *gin.Context) {
	var in dto.CreateBookmark
	if !decode(c, &in) {
		return
	}
	b, e := h.service.CreateBookmark(c.Request.Context(), user(c), in)
	if e != nil {
		fail(c, e)
		return
	}
	c.Header("Location", "/api/v1/bookmarks/"+b.ID.String())
	data(c, 201, b)
}
func (h *Handler) GetBookmark(c *gin.Context) {
	if !validIDs(c, "id") {
		return
	}
	b, e := h.service.Bookmark(c.Request.Context(), user(c), c.Param("id"))
	if e != nil {
		fail(c, e)
		return
	}
	data(c, 200, b)
}
func (h *Handler) PatchBookmark(c *gin.Context) {
	if !validIDs(c, "id") {
		return
	}
	var in dto.PatchBookmark
	if !decode(c, &in) {
		return
	}
	b, e := h.service.PatchBookmark(c.Request.Context(), user(c), c.Param("id"), in)
	if e != nil {
		fail(c, e)
		return
	}
	data(c, 200, b)
}
func (h *Handler) DeleteBookmark(c *gin.Context) {
	if !validIDs(c, "id") {
		return
	}
	if e := h.service.DeleteBookmark(c.Request.Context(), user(c), c.Param("id")); e != nil {
		fail(c, e)
		return
	}
	c.Status(204)
}
func (h *Handler) Refresh(c *gin.Context) {
	if !validIDs(c, "id") {
		return
	}
	if e := h.service.Refresh(c.Request.Context(), user(c), c.Param("id")); e != nil {
		fail(c, e)
		return
	}
	data(c, 202, gin.H{"status": "accepted"})
}
func (h *Handler) ListBookmarks(c *gin.Context) { h.list(c, "") }
func (h *Handler) ListBucketBookmarks(c *gin.Context) {
	if !validIDs(c, "id") {
		return
	}
	h.list(c, c.Param("id"))
}
func (h *Handler) list(c *gin.Context, bucket string) {
	f := dto.List{Search: c.Query("q"), Bucket: c.Query("bucket_id"), Tag: c.Query("tag_id"), Status: c.Query("metadata_status"), Sort: c.DefaultQuery("sort", "created_desc"), Page: 1, Limit: 20}
	allowed := map[string]bool{"q": true, "bucket_id": true, "tag_id": true, "inbox": true, "metadata_status": true, "sort": true, "page": true, "limit": true}
	for k, v := range c.Request.URL.Query() {
		if !allowed[k] || len(v) != 1 {
			fail(c, repositories.ErrInvalid)
			return
		}
	}
	if bucket != "" {
		if f.Bucket != "" && f.Bucket != bucket {
			fail(c, repositories.ErrInvalid)
			return
		}
		f.Bucket = bucket
		if c.Query("sort") == "" {
			f.Sort = "position"
		}
	}
	var e error
	if v, ok := c.GetQuery("page"); ok {
		f.Page, e = strconv.Atoi(v)
		if e != nil {
			fail(c, repositories.ErrInvalid)
			return
		}
	}
	if v, ok := c.GetQuery("limit"); ok {
		f.Limit, e = strconv.Atoi(v)
		if e != nil {
			fail(c, repositories.ErrInvalid)
			return
		}
	}
	if v, ok := c.GetQuery("inbox"); ok {
		if v != "true" && v != "false" {
			fail(c, repositories.ErrInvalid)
			return
		}
		f.Inbox = v == "true"
	}
	rows, p, e := h.service.ListBookmarks(c.Request.Context(), user(c), f)
	if e != nil {
		fail(c, e)
		return
	}
	c.JSON(200, gin.H{"data": rows, "pagination": p})
}
func (h *Handler) ListNamed(kind string) gin.HandlerFunc {
	return func(c *gin.Context) {
		v, e := h.service.ListNamed(c.Request.Context(), user(c), kind)
		if e != nil {
			fail(c, e)
			return
		}
		data(c, 200, v)
	}
}
func (h *Handler) GetNamed(kind string) gin.HandlerFunc {
	return func(c *gin.Context) {
		if !validIDs(c, "id") {
			return
		}
		v, e := h.service.Named(c.Request.Context(), user(c), kind, c.Param("id"))
		if e != nil {
			fail(c, e)
			return
		}
		data(c, 200, v)
	}
}
func (h *Handler) CreateNamed(kind string) gin.HandlerFunc {
	return func(c *gin.Context) {
		var in dto.Name
		if !decode(c, &in) {
			return
		}
		v, e := h.service.CreateNamed(c.Request.Context(), user(c), kind, in.Name)
		if e != nil {
			fail(c, e)
			return
		}
		data(c, 201, v)
	}
}
func (h *Handler) PatchNamed(kind string) gin.HandlerFunc {
	return func(c *gin.Context) {
		if !validIDs(c, "id") {
			return
		}
		var in dto.Name
		if !decode(c, &in) {
			return
		}
		v, e := h.service.PatchNamed(c.Request.Context(), user(c), kind, c.Param("id"), in.Name)
		if e != nil {
			fail(c, e)
			return
		}
		data(c, 200, v)
	}
}
func (h *Handler) DeleteNamed(kind string) gin.HandlerFunc {
	return func(c *gin.Context) {
		if !validIDs(c, "id") {
			return
		}
		if e := h.service.DeleteNamed(c.Request.Context(), user(c), kind, c.Param("id")); e != nil {
			fail(c, e)
			return
		}
		c.Status(204)
	}
}
func (h *Handler) BucketItems(order bool) gin.HandlerFunc {
	return func(c *gin.Context) {
		if !validIDs(c, "id") {
			return
		}
		var in dto.BookmarkIDs
		if !decode(c, &in) {
			return
		}
		if e := h.service.BucketItems(c.Request.Context(), user(c), c.Param("id"), in.BookmarkIDs, order); e != nil {
			fail(c, e)
			return
		}
		c.Status(204)
	}
}
func (h *Handler) RemoveBucketItem(c *gin.Context) {
	if !validIDs(c, "id", "bookmarkId") {
		return
	}
	if e := h.service.RemoveBucketItem(c.Request.Context(), user(c), c.Param("id"), c.Param("bookmarkId")); e != nil {
		fail(c, e)
		return
	}
	c.Status(204)
}
func (h *Handler) BookmarkTag(add bool) gin.HandlerFunc {
	return func(c *gin.Context) {
		if !validIDs(c, "id", "tagId") {
			return
		}
		if e := h.service.BookmarkTag(c.Request.Context(), user(c), c.Param("id"), c.Param("tagId"), add); e != nil {
			fail(c, e)
			return
		}
		c.Status(204)
	}
}
