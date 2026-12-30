package main

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"stash/backend/internal/config"
	"stash/backend/internal/database"
	"stash/backend/internal/handlers"
	"stash/backend/internal/metadata"
	"stash/backend/internal/middleware"
	"stash/backend/internal/repositories"
	"stash/backend/internal/routes"
	"stash/backend/internal/services"
	"stash/backend/internal/workers"
	"syscall"
)

func main() {
	if err := run(); err != nil {
		slog.Error(err.Error())
		os.Exit(1)
	}
}
func run() error {
	cfg, err := config.Load()
	if err != nil {
		return err
	}
	db, err := database.Connect(cfg.DatabaseURL)
	if err != nil {
		return errors.New("database connection failed")
	}
	sqlDB, err := db.DB()
	if err != nil {
		return errors.New("database initialization failed")
	}
	defer sqlDB.Close()
	repo := repositories.New(db)
	service := services.New(repo)
	handler := handlers.New(service)
	auth := middleware.NewVerifier(cfg.AuthURL, cfg.JWKSURL)
	router := routes.New(handler, auth, sqlDB, cfg.CORSOrigins)
	server := &http.Server{Addr: ":" + cfg.Port, Handler: router, ReadHeaderTimeout: cfg.ReadTimeout, ReadTimeout: cfg.ReadTimeout, WriteTimeout: cfg.WriteTimeout, IdleTimeout: cfg.IdleTimeout, MaxHeaderBytes: 32 << 10}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	workerCtx, cancelWorkers := context.WithCancel(context.Background())
	defer cancelWorkers()
	pool := workers.New(repo, metadata.New(cfg.MetadataTimeout), cfg.Workers, cfg.PollInterval, cfg.Lease, cfg.MetadataTimeout)
	pool.Start(workerCtx)
	serverErr := make(chan error, 1)
	go func() { serverErr <- server.ListenAndServe() }()
	select {
	case <-ctx.Done():
	case err = <-serverErr:
		if errors.Is(err, http.ErrServerClosed) {
			err = nil
		}
	}
	cancelWorkers()
	shutdownCtx, cancel := context.WithTimeout(context.Background(), cfg.ShutdownTimeout)
	defer cancel()
	if e := server.Shutdown(shutdownCtx); e != nil {
		_ = server.Close()
		if err == nil {
			err = errors.New("HTTP shutdown timed out")
		}
	}
	pool.Wait()
	if err != nil {
		return errors.New("HTTP server failed")
	}
	return nil
}
