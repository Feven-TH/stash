# Stash

Universal bookmarking app with a Go API and a responsive React frontend. Bookmarks can belong to multiple buckets, carry tags, and be searched with case-insensitive partial matches across titles, descriptions, URLs and tags. Metadata extraction runs asynchronously through a persistent PostgreSQL queue inside the API process.

## Run locally

Requires Go 1.26.1+, PostgreSQL with migrations 1–4 applied, and Neon Managed Better Auth. No Redis, paid API, or additional worker service is needed.

1. Copy `.env.example` to `backend/.env`, and fill in your database and Neon Auth values. Keep credentials out of source control.
2. Apply the existing migrations using the [golang-migrate CLI](https://github.com/golang-migrate/migrate/tree/master/cmd/migrate). From `backend/`, with `DATABASE_URL` available in your shell:

   ```sh
   migrate -path migrations -database "$DATABASE_URL" up
   ```

   The API never runs migrations or `AutoMigrate`. Migrations 1–4 are unchanged; no new schema is required. Use the direct database endpoint for migration administration when required by your Neon setup.
3. Start the API:

   ```sh
   cd backend
   go mod download
   go run ./cmd/api
   ```

`GET /health` is public liveness; `GET /health/db` is public database readiness. All application endpoints require a verified bearer JWT. See [API documentation](backend/docs/API.md).

## Configuration

The process loads `.env` from its working directory; existing environment variables take precedence. Start it from `backend/` when using `backend/.env`.

| Variable | Default / purpose |
| --- | --- |
| `DATABASE_URL` | Required PostgreSQL connection URL; keep production TLS enabled |
| `AUTH_URL` | Required HTTPS URL from Neon Auth settings, including its auth path |
| `JWKS_URL` | Required HTTPS JWKS endpoint from the same Neon Auth instance |
| `APP_ENV` | `production`; `development` adds the two exact local Vite origins on port 5173 |
| `PORT` | `8080` |
| `CORS_ORIGINS` | Empty; comma-separated exact browser origins without trailing slashes |
| `METADATA_WORKERS` | `3`, range 1–32 |
| `WORKER_POLL_INTERVAL` | `2s` |
| `WORKER_LEASE` | `60s`; must exceed metadata timeout by at least 10 seconds |
| `METADATA_TIMEOUT` | `15s` total network request duration |
| `SERVER_READ_TIMEOUT` | `10s`, also applies to reading headers |
| `SERVER_WRITE_TIMEOUT` | `20s` |
| `SERVER_IDLE_TIMEOUT` | `60s` |
| `SHUTDOWN_TIMEOUT` | `25s` for draining HTTP requests |
| `TEST_DATABASE_URL` | Optional, separate test database; name must end in `_test` |

Authentication follows [Neon's Managed Better Auth JWT documentation](https://neon.com/docs/auth/guides/plugins/jwt): Ed25519/EdDSA signatures, required expiry and subject, and issuer **and audience** equal to the origin of `AUTH_URL` (scheme and host, without the path). The configured JWKS URL is used directly. Keys are cached for five minutes; an unknown key ID triggers a refresh, throttled to once every five seconds. Failed or expired caches fail closed. This verifier targets Managed Better Auth session JWTs; legacy Stack Auth and OAuth Provider access tokens require a separately specified verification configuration.

## Design

`routes → middleware → handlers → services → repositories → PostgreSQL`, with constructor injection in `cmd/api`. DTOs distinguish omitted PATCH fields from explicit `null`. GORM models follow SQL migrations, including ownership columns and read-only generated `search_vector`. GORM handles CRUD; parameterized SQL handles search predicates and transactional queue claims. No local users table is created.

Bookmark creation, its single queue job and initial tag/bucket assignments commit together. Bookmark PATCH can replace tag and bucket memberships atomically with metadata edits; omitted relationship fields are preserved. Search ANDs whitespace-separated terms across partial title/description/URL/tag matches and composes with all filters and pagination. The database unique constraint handles simultaneous duplicate saves. Normalization lowercases scheme/host, removes default ports/fragments, and supplies `/` for an empty path; paths, escaped paths and query parameter order/values are preserved. Existing non-normalized data is not rewritten.

Workers claim due jobs using `FOR UPDATE SKIP LOCKED`, commit before HTTP requests, and finish with a lock token check. Attempts are counted when claimed: one initial attempt and three retries, with 5s, 10s and 20s backoff. Expired leases can be reclaimed; an expired fourth claim becomes failed. Shutdown cancels in-flight fetches and leaves their leases recoverable. Job and bookmark state changes commit together. SQL `CASE` expressions preserve manual title/description edits, including null and empty strings, during concurrent extraction. Refresh reuses the job, resets completed/failed jobs, and is idempotent while pending/processing.

Metadata extraction uses Open Graph, Twitter Card and HTML fallbacks. It only fetches HTTP(S) pages on ports 80/443, with a 2 MiB decoded-body limit, five-second dial/TLS limits, a redirect cap, and a total timeout. Every DNS answer must be public; connections use checked numeric IPs with the original hostname preserved for HTTP Host and TLS. Redirects repeat URL/DNS checks, environment proxies are disabled, and connections are not reused. Thumbnails are extracted as URLs; their bytes are never fetched by this backend. Future clients should consider their own image proxy/privacy controls before displaying arbitrary remote images.

Bucket mutations lock their bucket row to serialize append/remove/reorder operations. Reordering requires a full permutation of current membership. Deleting a bucket preserves bookmarks; inbox is derived from absent bucket membership. Tag and bucket names are trimmed and case-sensitive, following existing database uniqueness constraints.

## Verification

```sh
cd backend
gofmt -w cmd internal
go mod tidy
go build ./...
go vet ./...
go test ./...
```

Without `TEST_DATABASE_URL`, database tests explicitly skip; unit tests still run. To run integration tests, provision a **separate** PostgreSQL database. For example, a disposable local container:

```sh
docker run --detach --rm --name stash-mvp-test-db \
  --publish 127.0.0.1:55439:5432 \
  --env POSTGRES_USER=stash_test \
  --env POSTGRES_PASSWORD=local_test_only \
  --env POSTGRES_DB=stash_test postgres:17-alpine
TEST_DATABASE_URL='postgres://stash_test:local_test_only@127.0.0.1:55439/stash_test?sslmode=disable' go test -race -count=1 ./...
docker stop stash-mvp-test-db
```

Tests create a random schema within the test database, apply the unchanged migration SQL, and drop only that schema afterward. They never load `.env`, migrate or reset the application database, or invoke Neon Auth. Integration coverage includes CRUD, actual signed JWT authentication through HTTP, ownership isolation, database duplicate prevention and rollback, partial/tag search, literal wildcard escaping, combined filters and pagination, transactional relationship assignment and rollback, bucket ordering, parallel queue claims, retries, lease recovery, stale token rejection, and manual edit preservation. Unit tests cover JWT claim validation/key rotation and metadata URL/SSRF controls, extraction fallbacks, content types and body limits.


## Frontend

The React/TypeScript frontend lives in `frontend/`. It uses Vite, Tailwind CSS, React Router, TanStack Query, Lucide and Neon Auth, and connects to the existing Go API. See [frontend setup and validation](frontend/README.md) for public environment variables, trusted-origin configuration, responsive UI features and browser tests.

```sh
cd frontend
npm ci
cp .env.example .env.local
# Configure VITE_API_URL and VITE_AUTH_URL, then:
npm run dev
```

The existing bookmark POST/PATCH APIs accept relationship IDs; no new endpoints or schema migrations are required.

For local integration, keep `VITE_API_URL=http://localhost:8080/api/v1` in the frontend environment. Put `APP_ENV=development` and `CORS_ORIGINS=http://localhost:5173,http://127.0.0.1:5173` in **backend/.env**, then restart the Go process. `CORS_ALLOWED_ORIGINS` is not a Stash variable, and backend settings in frontend/.env have no effect. Neon Auth has its own trusted-origin list: enable localhost access and explicitly allow the frontend origin you use, including `http://127.0.0.1:5173` when using that address. See the frontend README for the live-account check.
