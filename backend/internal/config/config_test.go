package config

import "testing"

func TestDevelopmentAndProductionOrigins(t *testing.T) {
	for _, tc := range []struct {
		name, environment, origins string
		want                       []string
	}{
		{"development defaults", "development", "", []string{"http://localhost:5173", "http://127.0.0.1:5173"}},
		{"development deduplicates", "development", "http://localhost:5173", []string{"http://localhost:5173", "http://127.0.0.1:5173"}},
		{"production explicit", "production", "https://stash.example", []string{"https://stash.example"}},
		{"production closed by default", "", "", nil},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Setenv("DATABASE_URL", "postgres://test-only")
			t.Setenv("AUTH_URL", "https://auth.example/neondb/auth")
			t.Setenv("JWKS_URL", "https://auth.example/neondb/auth/.well-known/jwks.json")
			t.Setenv("APP_ENV", tc.environment)
			t.Setenv("CORS_ORIGINS", tc.origins)
			cfg, err := Load()
			if err != nil {
				t.Fatal(err)
			}
			if len(cfg.CORSOrigins) != len(tc.want) {
				t.Fatalf("origins: %v", cfg.CORSOrigins)
			}
			for i, want := range tc.want {
				if cfg.CORSOrigins[i] != want {
					t.Fatalf("origins: %v", cfg.CORSOrigins)
				}
			}
		})
	}
}
func TestRejectInvalidOriginConfiguration(t *testing.T) {
	t.Setenv("DATABASE_URL", "postgres://test-only")
	t.Setenv("AUTH_URL", "https://auth.example/auth")
	t.Setenv("JWKS_URL", "https://auth.example/auth/.well-known/jwks.json")
	t.Setenv("APP_ENV", "production")
	for _, origin := range []string{"*", "http://localhost:5173/", "https://user:pass@example.com", "https://example.com?x=1"} {
		t.Setenv("CORS_ORIGINS", origin)
		if _, err := Load(); err == nil {
			t.Fatalf("accepted %q", origin)
		}
	}
}
