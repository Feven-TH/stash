BEGIN;

DROP TABLE metadata_jobs;

ALTER TABLE bookmarks
DROP CONSTRAINT chk_bookmark_metadata_status,
DROP COLUMN metadata_fetched_at,
DROP COLUMN description_manually_edited,
DROP COLUMN title_manually_edited;

COMMIT;
