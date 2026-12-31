package routes

import (
	"github.com/gin-gonic/gin"
	"net/http"
	"net/http/httptest"
	"stash/backend/internal/middleware"
	"strings"
	"testing"
)

func TestPreflightBeforeAuthentication(t *testing.T) {
	gin.SetMode(gin.TestMode)
	origins := []string{"http://localhost:5173", "http://127.0.0.1:5173"}
	router := New(nil, middleware.NewVerifier("https://auth.example/auth", "https://auth.example/jwks"), nil, origins)
	for _, origin := range origins {
		for _, path := range []string{"/api/v1/bookmarks", "/api/v1/buckets", "/api/v1/tags"} {
			req := httptest.NewRequest(http.MethodOptions, path, nil)
			req.Header.Set("Origin", origin)
			req.Header.Set("Access-Control-Request-Method", "POST")
			req.Header.Set("Access-Control-Request-Headers", "authorization, Content-Type")
			res := httptest.NewRecorder()
			router.ServeHTTP(res, req)
			if res.Code != 204 || res.Header().Get("Access-Control-Allow-Origin") != origin {
				t.Fatalf("%s %s: %d %v", origin, path, res.Code, res.Header())
			}
			if res.Header().Get("Access-Control-Allow-Credentials") != "" {
				t.Fatal("Go API must not enable cross-origin cookie credentials")
			}
			if !strings.Contains(res.Header().Get("Access-Control-Allow-Headers"), "Authorization") {
				t.Fatal("missing bearer header permission")
			}
			// The actual request remains protected and its 401 must be readable by the browser.
			req = httptest.NewRequest(http.MethodGet, path, nil)
			req.Header.Set("Origin", origin)
			res = httptest.NewRecorder()
			router.ServeHTTP(res, req)
			if res.Code != 401 || res.Header().Get("Access-Control-Allow-Origin") != origin {
				t.Fatalf("authentication/CORS ordering: %d %v", res.Code, res.Header())
			}
		}
	}
	for _, tc := range []struct{ origin, method, headers string }{
		{"https://evil.example", "POST", "authorization"},
		{"http://localhost:5173.evil.example", "GET", "authorization"},
		{"http://localhost:5173", "PUT", "authorization"},
		{"http://localhost:5173", "POST", "X-Unsupported"},
	} {
		req := httptest.NewRequest(http.MethodOptions, "/api/v1/bookmarks", nil)
		req.Header.Set("Origin", tc.origin)
		req.Header.Set("Access-Control-Request-Method", tc.method)
		req.Header.Set("Access-Control-Request-Headers", tc.headers)
		res := httptest.NewRecorder()
		router.ServeHTTP(res, req)
		if res.Code != 403 {
			t.Fatalf("disallowed preflight: %d", res.Code)
		}
		if strings.Contains(tc.origin, "evil") && res.Header().Get("Access-Control-Allow-Origin") != "" {
			t.Fatal("untrusted origin permitted")
		}
	}
	req := httptest.NewRequest(http.MethodGet, "/bookmarks", nil)
	req.Header.Set("Origin", origins[0])
	res := httptest.NewRecorder()
	router.ServeHTTP(res, req)
	if res.Code != 404 {
		t.Fatal("unprefixed route unexpectedly registered")
	}
}
