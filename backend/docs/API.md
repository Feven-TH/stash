# Stash API v1

Base path: `/api/v1`. Send `Authorization: Bearer <Neon session JWT>` on all application requests, and `Content-Type: application/json` for JSON bodies. Obtain the JWT through Neon Auth's SDK/session flow. No password or sign-in endpoints are provided here.

Success: `{"data": ...}`. Lists of bookmarks additionally include `"pagination":{"page":1,"limit":20,"total":42}`. Errors: `{"error":{"code":"invalid_request","message":"..."}}`. Deletes and membership mutations return 204 with no body. Errors use 400 validation, 401 authentication, 404 missing/unowned resource, 409 uniqueness conflict, 415 content type, and 500 unexpected failure. Unowned resources are indistinguishable from missing ones.

JSON bodies are limited to 64 KiB and reject unknown fields and trailing documents. IDs must be nonzero UUIDs. Names contain 1–200 characters after trimming. Titles are limited to 2,000 characters and descriptions to 10,000.

## Bookmarks

| Method | Path | Body / behavior |
| --- | --- | --- |
| GET | `/bookmarks` | Paginated list, query parameters below |
| POST | `/bookmarks` | `{"url":"https://example.com/article","title":"Optional title","description":"Optional description"}` → 201 immediately, with `Location` header; asynchronous metadata |
| GET | `/bookmarks/:id` | Single bookmark |
| PATCH | `/bookmarks/:id` | `{"title":"Updated","description":null}` → updated bookmark |
| DELETE | `/bookmarks/:id` | Delete bookmark, memberships and metadata job |
| POST | `/bookmarks/:id/refresh` | No body; 202 `{"data":{"status":"accepted"}}` |

Title and description may be omitted, strings, or `null` on creation. Explicit values are considered manual edits. PATCH requires at least one of these fields; `null` clears to SQL NULL, `""` clears to an empty string, omission leaves the value unchanged. These manual edits persist through extraction/refresh. URLs are immutable; save a new bookmark to change one. Private pages, network failures, unsupported content and SSRF blocks never prevent the initial save.

Bookmark fields: `id`, `url`, `normalized_url`, `title`, `description`, `thumbnail_url`, `metadata_status`, `title_manually_edited`, `description_manually_edited`, `metadata_fetched_at`, `created_at`, `updated_at`. Nullable text/time fields use JSON null. Internal owner IDs, job diagnostics and generated vectors are not returned. Statuses: `pending`, `processing`, `completed`, `failed`.

| Query | Default | Values |
| --- | --- | --- |
| `q` | empty | Plain-text full-text query, maximum 1,000 bytes; PostgreSQL `simple` configuration |
| `bucket_id` | none | Owned bucket UUID |
| `tag_id` | none | Owned tag UUID |
| `inbox` | `false` | `true` / `false`; no bucket memberships |
| `metadata_status` | all | `pending`, `processing`, `completed`, `failed` |
| `sort` | `created_desc` | `created_desc`, `created_asc`, `updated_desc`, `title_asc`, `position` |
| `page` | `1` | 1–1,000,000 |
| `limit` | `20` | 1–100 |

Filters combine with AND. `position` requires a bucket filter. Search matches the bookmark's existing title/description/URL vector or an associated tag's name vector, using `plainto_tsquery`; multiple terms must occur within the bookmark vector or a single tag vector. It is not substring search. Membership filters use EXISTS to avoid duplicate results; all sorts include an ID tie breaker. Pagination uses offsets and is deterministic for a stable dataset; concurrent writes can shift page boundaries. Counts and page reads use separate statements.

Example: `/bookmarks?q=databases&tag_id=<uuid>&bucket_id=<uuid>&sort=created_desc&page=1&limit=20`.

## Buckets

| Method | Path | Body / behavior |
| --- | --- | --- |
| GET / POST | `/buckets` | List / create with `{"name":"Reading"}` (201) |
| GET / PATCH / DELETE | `/buckets/:id` | Read / rename with `{"name":"Later"}` / delete |
| GET | `/buckets/:id/bookmarks` | Bookmark list; same filters and pagination; default sort `position` |
| POST | `/buckets/:id/bookmarks` | `{"bookmark_ids":["<uuid>","<uuid>"]}`; append up to 1,000 owned bookmarks |
| DELETE | `/buckets/:id/bookmarks/:bookmarkId` | Remove membership, preserving bookmark |
| PATCH | `/buckets/:id/bookmarks/order` | `{"bookmark_ids":["<uuid>","<uuid>"]}`; full membership permutation, at most 1,000 IDs |

Membership addition/removal is idempotent for existing owned resources. Duplicate IDs in input are rejected. Missing or foreign bookmark IDs reject the entire mutation. Reorder is transactional and rejects missing/extra IDs; an empty list is valid only for an empty bucket. Large buckets exceeding 1,000 items cannot be reordered in one request in this MVP. Buckets and tags return `id`, `name`, `created_at`, and `updated_at`. Their list endpoints return all owned rows, sorted by name and ID.

## Tags

| Method | Path | Body / behavior |
| --- | --- | --- |
| GET / POST | `/tags` | List / create with `{"name":"research"}` (201) |
| GET / PATCH / DELETE | `/tags/:id` | Read / rename with `{"name":"science"}` / delete |
| POST / DELETE | `/bookmarks/:id/tags/:tagId` | Idempotent assignment / removal, no body |

Assign multiple tags through repeated membership calls. Use `tag_id` on bookmark listing to retrieve a tag's bookmarks. Deleting a tag preserves bookmarks. Name uniqueness is per user and case-sensitive for both buckets and tags.

## Health and CORS

`GET /health` and `GET /health/db` are public. Readiness returns 503 if PostgreSQL does not respond within two seconds. CORS allows only configured exact origins, methods GET/POST/PATCH/DELETE/OPTIONS, and headers Authorization/Content-Type. Allowed preflight requests return 204 without authentication; disallowed origins receive no CORS permission and preflights return 403. CORS is a browser policy; authentication still protects application data.
