BEGIN;

ALTER TABLE bookmarks
ADD COLUMN search_vector TSVECTOR
GENERATED ALWAYS AS (
    setweight(
        to_tsvector('simple', COALESCE(title, '')),
        'A'
    )
    ||
    setweight(
        to_tsvector('simple', COALESCE(description, '')),
        'B'
    )
    ||
    setweight(
        to_tsvector('simple', COALESCE(url, '')),
        'C'
    )
) STORED;

CREATE INDEX idx_bookmarks_search
ON bookmarks USING GIN(search_vector);

CREATE INDEX idx_bookmarks_user_created
ON bookmarks(user_id, created_at DESC, id DESC);

CREATE INDEX idx_bookmarks_user_metadata_status
ON bookmarks(user_id, metadata_status);

CREATE INDEX idx_tags_name_search
ON tags USING GIN(
    to_tsvector('simple', name)
);

COMMIT;
