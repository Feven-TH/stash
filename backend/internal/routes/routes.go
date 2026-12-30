package routes

import (
	"context"
	"database/sql"
	"github.com/gin-gonic/gin"
	"io"
	"log/slog"
	"stash/backend/internal/handlers"
	"stash/backend/internal/middleware"
	"time"
)

func New(h *handlers.Handler, auth *middleware.Verifier, db *sql.DB, origins []string) *gin.Engine {
	r := gin.New()
	r.Use(gin.CustomRecoveryWithWriter(io.Discard, func(c *gin.Context, _ any) {
		slog.Error("HTTP panic recovered")
		c.AbortWithStatusJSON(500, gin.H{"error": gin.H{"code": "internal_error", "message": "request could not be completed"}})
	}), middleware.CORS(origins))
	r.HandleMethodNotAllowed = true
	r.NoRoute(func(c *gin.Context) {
		c.JSON(404, gin.H{"error": gin.H{"code": "not_found", "message": "route not found"}})
	})
	r.NoMethod(func(c *gin.Context) {
		c.JSON(405, gin.H{"error": gin.H{"code": "method_not_allowed", "message": "method not allowed"}})
	})
	r.GET("/health", func(c *gin.Context) { c.JSON(200, gin.H{"data": gin.H{"status": "ok", "service": "stash-api"}}) })
	r.GET("/health/db", func(c *gin.Context) {
		ctx, cancel := context.WithTimeout(c.Request.Context(), 2*time.Second)
		defer cancel()
		if e := db.PingContext(ctx); e != nil {
			c.JSON(503, gin.H{"error": gin.H{"code": "database_unavailable", "message": "database unavailable"}})
			return
		}
		c.JSON(200, gin.H{"data": gin.H{"database": "connected"}})
	})
	api := r.Group("/api/v1", auth.Require())
	api.GET("/bookmarks", h.ListBookmarks)
	api.POST("/bookmarks", h.CreateBookmark)
	api.GET("/bookmarks/:id", h.GetBookmark)
	api.PATCH("/bookmarks/:id", h.PatchBookmark)
	api.DELETE("/bookmarks/:id", h.DeleteBookmark)
	api.POST("/bookmarks/:id/refresh", h.Refresh)
	for _, kind := range []string{"buckets", "tags"} {
		api.GET("/"+kind, h.ListNamed(kind))
		api.POST("/"+kind, h.CreateNamed(kind))
		api.GET("/"+kind+"/:id", h.GetNamed(kind))
		api.PATCH("/"+kind+"/:id", h.PatchNamed(kind))
		api.DELETE("/"+kind+"/:id", h.DeleteNamed(kind))
	}
	api.GET("/buckets/:id/bookmarks", h.ListBucketBookmarks)
	api.POST("/buckets/:id/bookmarks", h.BucketItems(false))
	api.PATCH("/buckets/:id/bookmarks/order", h.BucketItems(true))
	api.DELETE("/buckets/:id/bookmarks/:bookmarkId", h.RemoveBucketItem)
	api.POST("/bookmarks/:id/tags/:tagId", h.BookmarkTag(true))
	api.DELETE("/bookmarks/:id/tags/:tagId", h.BookmarkTag(false))
	_ = r.SetTrustedProxies(nil)
	return r
}
