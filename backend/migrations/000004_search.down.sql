BEGIN;

DROP INDEX idx_tags_name_search;
DROP INDEX idx_bookmarks_user_metadata_status;
DROP INDEX idx_bookmarks_user_created;
DROP INDEX idx_bookmarks_search;

ALTER TABLE bookmarks
DROP COLUMN search_vector;

COMMIT;
