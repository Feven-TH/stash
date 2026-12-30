package middleware

import (
	"github.com/gin-gonic/gin"
	"net/http"
)

func CORS(origins []string) gin.HandlerFunc {
	allowed := map[string]bool{}
	for _, o := range origins {
		allowed[o] = true
	}
	return func(c *gin.Context) {
		c.Writer.Header().Add("Vary", "Origin")
		origin := c.GetHeader("Origin")
		if allowed[origin] {
			c.Header("Access-Control-Allow-Origin", origin)
			c.Header("Access-Control-Allow-Methods", "GET, POST, PATCH, DELETE, OPTIONS")
			c.Header("Access-Control-Allow-Headers", "Authorization, Content-Type")
			c.Header("Access-Control-Max-Age", "600")
		}
		if c.Request.Method == http.MethodOptions && c.GetHeader("Access-Control-Request-Method") != "" {
			if !allowed[origin] {
				c.AbortWithStatusJSON(403, gin.H{"error": gin.H{"code": "forbidden", "message": "origin is not allowed"}})
				return
			}
			c.AbortWithStatus(204)
			return
		}
		c.Next()
	}
}
