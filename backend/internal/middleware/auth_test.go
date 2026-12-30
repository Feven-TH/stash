package middleware

import (
	"context"
	"crypto/ed25519"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"github.com/golang-jwt/jwt/v5"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"
	"time"
)

func TestJWTValidationAndRotation(t *testing.T) {
	pub, priv, _ := ed25519.GenerateKey(rand.Reader)
	pub2, priv2, _ := ed25519.GenerateKey(rand.Reader)
	var rotate atomic.Bool
	var calls atomic.Int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls.Add(1)
		kid, key := "one", pub
		if rotate.Load() {
			kid, key = "two", pub2
		}
		_ = json.NewEncoder(w).Encode(map[string]any{"keys": []any{map[string]any{"kid": kid, "kty": "OKP", "crv": "Ed25519", "x": base64.RawURLEncoding.EncodeToString(key)}}})
	}))
	defer server.Close()
	v := NewVerifier("https://auth.example/neondb/auth", server.URL)
	claims := func() jwt.RegisteredClaims {
		return jwt.RegisteredClaims{Subject: "user-a", Issuer: "https://auth.example", Audience: jwt.ClaimStrings{"https://auth.example"}, ExpiresAt: jwt.NewNumericDate(time.Now().Add(time.Minute))}
	}
	sign := func(c jwt.RegisteredClaims, kid string, key ed25519.PrivateKey) string {
		token := jwt.NewWithClaims(jwt.SigningMethodEdDSA, c)
		token.Header["kid"] = kid
		s, e := token.SignedString(key)
		if e != nil {
			t.Fatal(e)
		}
		return s
	}
	if u, e := v.Verify(context.Background(), sign(claims(), "one", priv)); e != nil || u != "user-a" {
		t.Fatalf("valid: %s %v", u, e)
	}
	for _, name := range []string{"expired", "no_exp", "issuer", "audience", "subject", "future", "signature", "algorithm"} {
		t.Run(name, func(t *testing.T) {
			c := claims()
			key := priv
			switch name {
			case "expired":
				c.ExpiresAt = jwt.NewNumericDate(time.Now().Add(-time.Minute))
			case "no_exp":
				c.ExpiresAt = nil
			case "issuer":
				c.Issuer = "https://other.example"
			case "audience":
				c.Audience = nil
			case "subject":
				c.Subject = ""
			case "future":
				c.NotBefore = jwt.NewNumericDate(time.Now().Add(time.Hour))
			case "signature":
				key = priv2
			}
			raw := sign(c, "one", key)
			if name == "algorithm" {
				token := jwt.NewWithClaims(jwt.SigningMethodHS256, c)
				token.Header["kid"] = "one"
				raw, _ = token.SignedString([]byte("test-only"))
			}
			if _, e := v.Verify(context.Background(), raw); e == nil {
				t.Fatal("invalid token accepted")
			}
		})
	}
	if calls.Load() != 1 {
		t.Fatalf("cache missed: %d", calls.Load())
	}
	rotate.Store(true)
	v.mu.Lock()
	v.attempted = time.Now().Add(-6 * time.Second)
	v.mu.Unlock()
	if _, e := v.Verify(context.Background(), sign(claims(), "two", priv2)); e != nil {
		t.Fatalf("rotation: %v", e)
	}
	for i := 0; i < 5; i++ {
		_, _ = v.Verify(context.Background(), sign(claims(), "unknown", priv))
	}
	if calls.Load() != 2 {
		t.Fatal("unknown-kid requests not throttled")
	}
}
