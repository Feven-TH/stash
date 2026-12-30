package workers

import (
	"context"
	"log/slog"
	"stash/backend/internal/metadata"
	"stash/backend/internal/repositories"
	"sync"
	"time"
)

type Pool struct {
	repo                 *repositories.Repository
	fetcher              metadata.Fetcher
	count                int
	poll, lease, timeout time.Duration
	wg                   sync.WaitGroup
}

func New(r *repositories.Repository, f metadata.Fetcher, count int, poll, lease, timeout time.Duration) *Pool {
	return &Pool{repo: r, fetcher: f, count: count, poll: poll, lease: lease, timeout: timeout}
}
func (p *Pool) Start(ctx context.Context) {
	for i := 0; i < p.count; i++ {
		p.wg.Add(1)
		go func() { defer p.wg.Done(); p.run(ctx) }()
	}
}
func (p *Pool) Wait() { p.wg.Wait() }
func (p *Pool) run(ctx context.Context) {
	for ctx.Err() == nil {
		job, err := p.repo.Claim(ctx, p.lease)
		if ctx.Err() != nil {
			return
		}
		if err != nil {
			slog.Error("metadata job claim failed")
		}
		if err != nil || job == nil {
			timer := time.NewTimer(p.poll)
			select {
			case <-ctx.Done():
				timer.Stop()
				return
			case <-timer.C:
			}
			continue
		}
		fetchCtx, cancel := context.WithTimeout(ctx, p.timeout)
		result, fetchErr := p.fetcher.Fetch(fetchCtx, job.URL)
		cancel()
		if ctx.Err() != nil {
			return
		} // Leave the lease for recovery on the next process start.
		finishCtx, finishCancel := context.WithTimeout(ctx, 5*time.Second)
		if err = p.repo.Finish(finishCtx, job, result, fetchErr); err != nil && ctx.Err() == nil {
			slog.Error("metadata job completion failed")
		}
		finishCancel()
	}
}
