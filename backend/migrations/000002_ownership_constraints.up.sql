BEGIN;

ALTER TABLE bookmarks
ADD CONSTRAINT uq_bookmarks_owner UNIQUE (id, user_id);

ALTER TABLE buckets
ADD CONSTRAINT uq_buckets_owner UNIQUE (id, user_id);

ALTER TABLE tags
ADD CONSTRAINT uq_tags_owner UNIQUE (id, user_id);

ALTER TABLE bucket_items ADD COLUMN user_id TEXT;

UPDATE bucket_items bi
SET user_id = b.user_id
FROM buckets b
WHERE bi.bucket_id = b.id;

ALTER TABLE bucket_items
ALTER COLUMN user_id SET NOT NULL;

ALTER TABLE bucket_items
ADD CONSTRAINT fk_bucket_items_bucket_owner
FOREIGN KEY (bucket_id, user_id)
REFERENCES buckets(id, user_id)
ON DELETE CASCADE;

ALTER TABLE bucket_items
ADD CONSTRAINT fk_bucket_items_bookmark_owner
FOREIGN KEY (bookmark_id, user_id)
REFERENCES bookmarks(id, user_id)
ON DELETE CASCADE;

ALTER TABLE bookmark_tags ADD COLUMN user_id TEXT;

UPDATE bookmark_tags bt
SET user_id = b.user_id
FROM bookmarks b
WHERE bt.bookmark_id = b.id;

ALTER TABLE bookmark_tags
ALTER COLUMN user_id SET NOT NULL;

ALTER TABLE bookmark_tags
ADD CONSTRAINT fk_bookmark_tags_bookmark_owner
FOREIGN KEY (bookmark_id, user_id)
REFERENCES bookmarks(id, user_id)
ON DELETE CASCADE;

ALTER TABLE bookmark_tags
ADD CONSTRAINT fk_bookmark_tags_tag_owner
FOREIGN KEY (tag_id, user_id)
REFERENCES tags(id, user_id)
ON DELETE CASCADE;

COMMIT;
