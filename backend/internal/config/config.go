package config

import (
	"fmt"
	"github.com/joho/godotenv"
	"net/url"
	"os"
	"strconv"
	"strings"
	"time"
)

type Config struct {
	Environment, Port, DatabaseURL, AuthURL, JWKSURL        string
	CORSOrigins                                             []string
	Workers                                                 int
	PollInterval, Lease, MetadataTimeout                    time.Duration
	ReadTimeout, WriteTimeout, IdleTimeout, ShutdownTimeout time.Duration
}

func Load() (Config, error) {
	_ = godotenv.Load()
	c := Config{Environment: env("APP_ENV", "production"), Port: env("PORT", "8080"), DatabaseURL: os.Getenv("DATABASE_URL"), AuthURL: os.Getenv("AUTH_URL"), JWKSURL: os.Getenv("JWKS_URL")}
	if c.Environment != "development" && c.Environment != "production" {
		return c, fmt.Errorf("APP_ENV must be development or production")
	}
	if c.DatabaseURL == "" {
		return c, fmt.Errorf("DATABASE_URL is required")
	}
	for name, raw := range map[string]string{"AUTH_URL": c.AuthURL, "JWKS_URL": c.JWKSURL} {
		u, e := url.Parse(raw)
		if e != nil || u.Scheme != "https" || u.Hostname() == "" || u.User != nil || u.RawQuery != "" || u.Fragment != "" {
			return c, fmt.Errorf("%s must be an HTTPS URL without credentials, query or fragment", name)
		}
	}
	var e error
	c.Workers, e = strconv.Atoi(env("METADATA_WORKERS", "3"))
	if e != nil || c.Workers < 1 || c.Workers > 32 {
		return c, fmt.Errorf("METADATA_WORKERS must be 1..32")
	}
	for name, target := range map[string]*time.Duration{"WORKER_POLL_INTERVAL": &c.PollInterval, "WORKER_LEASE": &c.Lease, "METADATA_TIMEOUT": &c.MetadataTimeout, "SERVER_READ_TIMEOUT": &c.ReadTimeout, "SERVER_WRITE_TIMEOUT": &c.WriteTimeout, "SERVER_IDLE_TIMEOUT": &c.IdleTimeout, "SHUTDOWN_TIMEOUT": &c.ShutdownTimeout} {
		defaults := map[string]string{"WORKER_POLL_INTERVAL": "2s", "WORKER_LEASE": "60s", "METADATA_TIMEOUT": "15s", "SERVER_READ_TIMEOUT": "10s", "SERVER_WRITE_TIMEOUT": "20s", "SERVER_IDLE_TIMEOUT": "60s", "SHUTDOWN_TIMEOUT": "25s"}
		*target, e = time.ParseDuration(env(name, defaults[name]))
		if e != nil || *target <= 0 {
			return c, fmt.Errorf("%s must be a positive duration", name)
		}
	}
	if c.Lease < c.MetadataTimeout+10*time.Second {
		return c, fmt.Errorf("WORKER_LEASE must exceed METADATA_TIMEOUT by at least 10s")
	}
	for _, origin := range strings.Split(os.Getenv("CORS_ORIGINS"), ",") {
		if origin = strings.TrimSpace(origin); origin != "" {
			u, e := url.Parse(origin)
			if e != nil || (u.Scheme != "https" && u.Scheme != "http") || u.Host == "" || u.User != nil || u.Path != "" || u.RawQuery != "" || u.Fragment != "" {
				return c, fmt.Errorf("CORS_ORIGINS must contain exact HTTP(S) origins")
			}
			c.CORSOrigins = append(c.CORSOrigins, origin)
		}
	}
	if c.Environment == "development" {
		for _, local := range []string{"http://localhost:5173", "http://127.0.0.1:5173"} {
			found := false
			for _, origin := range c.CORSOrigins {
				if origin == local {
					found = true
				}
			}
			if !found {
				c.CORSOrigins = append(c.CORSOrigins, local)
			}
		}
	}
	return c, nil
}
func env(k, d string) string {
	if v := os.Getenv(k); v != "" {
		return v
	}
	return d
}
