# Stash frontend

Responsive React + TypeScript client for the existing Stash Go API. Built with Vite, Tailwind CSS, React Router, TanStack Query, Lucide, Neon Auth, and Radix's accessible dialogs and menus. All dependencies are free and open source.

## Run

Requires Node.js 22.12+ (or a supported newer Node LTS) and npm.

```sh
cd frontend
npm ci
cp .env.example .env.local
# Fill in the two public URLs, then:
npm run dev
```

Open the Vite URL printed in the terminal, normally `http://127.0.0.1:5173`. The app shows a setup message when public configuration is missing; it never falls back to fake bookmarks or an authentication bypass.

| Variable | Value |
| --- | --- |
| `VITE_API_URL` | Full API base URL including `/api/v1`, for example `http://localhost:8080/api/v1` |
| `VITE_AUTH_URL` | The same Neon Managed Better Auth URL used by the Go backend, including its auth path |

Only public URLs belong in Vite configuration: all `VITE_*` values are visible to visitors. Never copy `DATABASE_URL`, connection credentials, JWKS secrets, or other server values into the frontend.

In **backend/.env**, use `APP_ENV=development` to allow both `http://localhost:5173` and `http://127.0.0.1:5173`; `CORS_ORIGINS` can add other exact origins. Restart the API after changing its environment. Production defaults to explicit allowlisted origins only. Do not put `CORS_ALLOWED_ORIGINS` or backend variables in frontend/.env. In the Neon Console Auth settings for the same branch, enable localhost access and add the exact frontend origin to trusted domains/origins, including `http://127.0.0.1:5173` if used. `localhost` and `127.0.0.1` are distinct origins. The managed auth service's cookie/Origin checks are separate from the Go API's Bearer-token CORS policy. Use HTTPS in production. Browser cookie restrictions may require Neon custom-domain/shared-parent-domain setup; follow [Neon's JWT guidance](https://neon.com/docs/auth/guides/plugins/jwt) and [Auth troubleshooting](https://neon.com/docs/auth/troubleshooting). Neon Console settings must be configured in your Neon project.

## Experience

- Dark-first forest-green interface with a matching persistent light theme.
- Desktop sidebar and mobile bottom navigation, responsive card/list views, keyboard-accessible menus and dialogs.
- Library, Inbox, Search, Collections, collection detail, Tags, tag detail, Settings, registration and sign-in.
- Save a URL with an optional title, multiple tags and one collection; omit the collection for Inbox. Searchable pickers support inline creation, automatically select newly created items and show removable chips. Edit tags alongside title/description; delete; refresh metadata.
- Create, rename and delete collections/tags. Assign a bookmark to multiple collections and tags.
- Reorder a collection using accessible move-up/down controls, then save the full permutation.
- Combined case-insensitive partial search, bucket, tag, inbox and metadata-status filters; supported sorting and pagination.
- Pending metadata polling only while visible results contain pending/processing bookmarks.
- Empty/loading/error states, form validation, retry actions, mutation feedback and session-expiry handling.

The supplied request did not include visible reference screenshots. The implementation follows its written palette, mobile structure and typography direction. Realistic sample data exists only in browser-test fixtures, not in the production app.

## API and authentication

`src/api` owns typed API contracts and Bearer requests. Authentication uses `@neon/auth` with cookie credentials, checks the authenticated SDK session, and obtains a JWT through the SDK token endpoint. The Go backend verifies signatures and claims. Tokens are held in memory only, cached briefly, and refreshed once after a 401; the request is replayed only if the JWT changed. Session loss clears the query cache and returns to sign-in. Account changes invalidate in-flight token results.

Queries are invalidated after mutations. Bookmark saves and organization edits use atomic relationship assignments on the existing POST/PATCH APIs. Failed ownership validation or database writes roll back the entire change. Inline-created tags/collections are separate named entities and remain available if the dialog is cancelled. Duplicate names/URLs and other errors appear inline. Queries retry transient server errors once; authentication/client errors and network/CORS failures are not automatically retried. Queries already in error are not automatically refetched on focus/reconnect, and metadata polling stops on error.

Search sends the debounced `q` alongside filters and resets pagination when controls change. Every whitespace-separated term must partially match a title, description, URL or owned tag name, ignoring case. Terms may span different fields/tags; `%`, `_` and `\` are literal. The existing generated full-text vector is preserved but does not restrict substring matches.

The API does not embed collection/tag memberships on bookmarks. To show real labels and prechecked organization choices without adding endpoints, the client loads and caches all pages for each collection/tag through the documented filters. This creates more requests for large libraries; a future backend membership-summary endpoint could improve this. The existing filtered listing APIs are reused.

Manual ordering loads the full collection independently of active filters/pagination. The API's 1,000-bookmark reorder limit is enforced. Offset pagination can shift during concurrent writes, as documented by the backend. No content-type filters, favorites, sharing, image proxy, password management, or other unsupported server capabilities are invented. Favicons and thumbnails are loaded directly from their source using `no-referrer`; failures show deterministic pastel/icon fallbacks.

## Source layout

- `src/app`: providers, route protection, routing and error boundary.
- `src/components`: shared UI, branding, accessible dialogs/menus, feedback.
- `src/layouts`: responsive workspace shell and navigation.
- `src/features`: auth/session behavior, bookmark cards/dialogs, collection/tag dialogs.
- `src/pages`: library/search/detail, organization indexes, auth, settings.
- `src/api`, `src/types`: centralized API client and typed backend responses.
- `src/hooks`, `src/lib`: query hooks, preferences, configuration, URL utilities.
- `src/styles`: design tokens, light/dark themes and responsive styles.
- `tests`: isolated Playwright network fixtures and browser workflows.

## Validation

```sh
npm run lint
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

If Chrome is already installed, use `PLAYWRIGHT_CHROME_CHANNEL=chrome npm run test:e2e` instead of downloading Chromium. Browser tests start an isolated Vite server on port 4173 with test-only public URLs. They intercept auth/API traffic; they do not contact Neon or mutate the application database. They exercise desktop/mobile layout, persistence, JWT request headers, save/edit/delete/organization/refresh, full collection ordering, search and filters, organization CRUD, auth flows, session rejection, empty/error states and basic dialog keyboard behavior. Screenshots and retained failure traces are written to ignored `test-results/` paths.

Live Neon sign-in and end-to-end workflows against the real Go service require your public URLs, trusted origins and a test account. Start both services, then run `npm run check:live`. It opens a separate temporary Chrome session for you to sign in locally, then uses the real SDK token and API client to create/retrieve a bookmark, assign two tags and a collection, search all supported fields with combined filters/pagination, edit tags and move the bookmark to Inbox. It deletes only its uniquely named test records, signs out, and prints safe checks without credentials/tokens. No login bypass or mocked responses are used. If the check cannot complete, do not claim live authentication passed. Go integration tests independently exercise the real handlers, JWT verifier and disposable PostgreSQL database; see the root README.

## Production

`npm run build` emits `dist/`. Serve it over HTTPS from a static host, configure SPA fallback to `index.html` for client-side routes, and set the two public environment variables **before building**. `npm run preview` checks the production output locally; it is not a production server. No hosting or deployment is performed by this repository change.
