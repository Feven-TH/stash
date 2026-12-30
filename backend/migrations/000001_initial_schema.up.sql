BEGIN;

CREATE TABLE bookmarks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id TEXT NOT NULL,
    url TEXT NOT NULL,
    normalized_url TEXT NOT NULL,
    title TEXT,
    description TEXT,
    thumbnail_url TEXT,
    metadata_status TEXT NOT NULL DEFAULT 'pending',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE (user_id, normalized_url)
);

CREATE TABLE buckets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id TEXT NOT NULL,
    name TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE (user_id, name)
);

CREATE TABLE tags (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id TEXT NOT NULL,
    name TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE (user_id, name)
);

CREATE TABLE bucket_items (
    bucket_id UUID NOT NULL
        REFERENCES buckets(id) ON DELETE CASCADE,
    bookmark_id UUID NOT NULL
        REFERENCES bookmarks(id) ON DELETE CASCADE,
    position INTEGER NOT NULL,
    added_at TIMESTAMPTZ DEFAULT NOW(),
    PRIMARY KEY (bucket_id, bookmark_id)
);

CREATE TABLE bookmark_tags (
    bookmark_id UUID NOT NULL
        REFERENCES bookmarks(id) ON DELETE CASCADE,
    tag_id UUID NOT NULL
        REFERENCES tags(id) ON DELETE CASCADE,
    PRIMARY KEY (bookmark_id, tag_id)
);

CREATE INDEX idx_bucket_items_bookmark
    ON bucket_items(bookmark_id);

CREATE INDEX idx_bucket_items_position
    ON bucket_items(bucket_id, position);

CREATE INDEX idx_bookmark_tags_tag
    ON bookmark_tags(tag_id);

COMMIT;
