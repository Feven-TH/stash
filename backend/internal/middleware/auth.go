package middleware

import (
	"context"
	"crypto/ed25519"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/golang-jwt/jwt/v5"
)

// Verifier accepts only Neon Managed Better Auth session JWTs.
// JWKS refreshes are serialized and rate limited, including unknown-kid requests.
type Verifier struct {
	issuer, endpoint   string
	client             *http.Client
	mu                 sync.Mutex
	keys               map[string]ed25519.PublicKey
	fetched, attempted time.Time
}

func NewVerifier(authURL, jwksURL string) *Verifier {
	u, _ := url.Parse(authURL)
	return &Verifier{issuer: u.Scheme + "://" + u.Host, endpoint: jwksURL, client: &http.Client{Timeout: 5 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}, keys: map[string]ed25519.PublicKey{}}
}
func (v *Verifier) key(ctx context.Context, kid string) (ed25519.PublicKey, error) {
	v.mu.Lock()
	defer v.mu.Unlock()
	now := time.Now()
	key, ok := v.keys[kid]
	if ok && now.Sub(v.fetched) < 5*time.Minute {
		return key, nil
	}
	if now.Sub(v.attempted) < 5*time.Second {
		return nil, errors.New("JWKS refresh throttled")
	}
	v.attempted = now
	req, e := http.NewRequestWithContext(ctx, http.MethodGet, v.endpoint, nil)
	if e != nil {
		return nil, e
	}
	res, e := v.client.Do(req)
	if e != nil {
		return nil, e
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return nil, errors.New("JWKS unavailable")
	}
	body, e := io.ReadAll(io.LimitReader(res.Body, 1<<20+1))
	if e != nil || len(body) > 1<<20 {
		return nil, errors.New("invalid JWKS size")
	}
	var set struct {
		Keys []struct{ Kid, Kty, Crv, X, Use, Alg string }
	}
	if e = json.Unmarshal(body, &set); e != nil {
		return nil, e
	}
	keys := map[string]ed25519.PublicKey{}
	for _, k := range set.Keys {
		if k.Kty != "OKP" || k.Crv != "Ed25519" || k.Kid == "" || (k.Use != "" && k.Use != "sig") || (k.Alg != "" && k.Alg != "EdDSA") {
			continue
		}
		b, e := base64.RawURLEncoding.DecodeString(k.X)
		if e != nil || len(b) != ed25519.PublicKeySize {
			continue
		}
		if _, dup := keys[k.Kid]; dup {
			return nil, errors.New("duplicate JWK identifier")
		}
		keys[k.Kid] = ed25519.PublicKey(b)
	}
	if len(keys) == 0 {
		return nil, errors.New("no supported signing keys")
	}
	v.keys = keys
	v.fetched = now
	if key, ok = keys[kid]; ok {
		return key, nil
	}
	return nil, errors.New("unknown signing key")
}
func (v *Verifier) Verify(ctx context.Context, raw string) (string, error) {
	if len(raw) > 16384 {
		return "", errors.New("oversized token")
	}
	claims := jwt.RegisteredClaims{}
	token, e := jwt.ParseWithClaims(raw, &claims, func(t *jwt.Token) (any, error) {
		kid, ok := t.Header["kid"].(string)
		if !ok || kid == "" {
			return nil, errors.New("missing kid")
		}
		return v.key(ctx, kid)
	}, jwt.WithValidMethods([]string{"EdDSA"}), jwt.WithIssuer(v.issuer), jwt.WithAudience(v.issuer), jwt.WithExpirationRequired(), jwt.WithIssuedAt())
	if e != nil || !token.Valid || strings.TrimSpace(claims.Subject) == "" {
		return "", errors.New("invalid token")
	}
	return claims.Subject, nil
}
func (v *Verifier) Require() gin.HandlerFunc {
	return func(c *gin.Context) {
		fields := strings.Fields(c.GetHeader("Authorization"))
		if len(fields) != 2 || !strings.EqualFold(fields[0], "Bearer") {
			unauthorized(c)
			return
		}
		user, e := v.Verify(c.Request.Context(), fields[1])
		if e != nil {
			unauthorized(c)
			return
		}
		c.Set("user_id", user)
		c.Next()
	}
}
func unauthorized(c *gin.Context) {
	c.Header("WWW-Authenticate", "Bearer")
	c.AbortWithStatusJSON(401, gin.H{"error": gin.H{"code": "unauthorized", "message": "a valid bearer token is required"}})
}
