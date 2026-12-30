BEGIN;

ALTER TABLE bookmarks
ADD COLUMN title_manually_edited BOOLEAN NOT NULL DEFAULT FALSE,
ADD COLUMN description_manually_edited BOOLEAN NOT NULL DEFAULT FALSE,
ADD COLUMN metadata_fetched_at TIMESTAMPTZ;

ALTER TABLE bookmarks
ADD CONSTRAINT chk_bookmark_metadata_status
CHECK (
    metadata_status IN (
        'pending',
        'processing',
        'completed',
        'failed'
    )
);

CREATE TABLE metadata_jobs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    bookmark_id UUID NOT NULL UNIQUE
        REFERENCES bookmarks(id) ON DELETE CASCADE,

    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (
            status IN (
                'pending',
                'processing',
                'completed',
                'failed'
            )
        ),

    attempts INTEGER NOT NULL DEFAULT 0
        CHECK (attempts BETWEEN 0 AND 4),

    next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    locked_at TIMESTAMPTZ,
    lock_token UUID,
    last_error TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_metadata_jobs_pending
ON metadata_jobs(next_attempt_at)
WHERE status = 'pending';

CREATE INDEX idx_metadata_jobs_locked
ON metadata_jobs(locked_at)
WHERE status = 'processing';

INSERT INTO metadata_jobs (bookmark_id)
SELECT id
FROM bookmarks
WHERE metadata_status = 'pending'
ON CONFLICT (bookmark_id) DO NOTHING;

COMMIT;
