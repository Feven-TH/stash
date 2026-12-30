BEGIN;

ALTER TABLE bookmark_tags
DROP CONSTRAINT fk_bookmark_tags_tag_owner,
DROP CONSTRAINT fk_bookmark_tags_bookmark_owner,
DROP COLUMN user_id;

ALTER TABLE bucket_items
DROP CONSTRAINT fk_bucket_items_bookmark_owner,
DROP CONSTRAINT fk_bucket_items_bucket_owner,
DROP COLUMN user_id;

ALTER TABLE tags
DROP CONSTRAINT uq_tags_owner;

ALTER TABLE buckets
DROP CONSTRAINT uq_buckets_owner;

ALTER TABLE bookmarks
DROP CONSTRAINT uq_bookmarks_owner;

COMMIT;
