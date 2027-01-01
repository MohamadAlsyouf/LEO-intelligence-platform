# Deploying LEO to GEO

Local review needs only `npm ci` and `npm start`.

## Cloudflare Pages and GitHub Actions

The cloud build serves the atlas from Pages. A Pages Function serves the root document for workspace, lesson and object paths. Only `/api/*` reads the public [catalog release](https://github.com/MohamadAlsyouf/LEO-intelligence-platform/releases/tag/orbit-catalog) without a token. Browsers fetch the compressed snapshot from the same origin and validate the decoded bytes before displaying or storing it. The public API denies access to edition history.

Every push to `main` starts the [release workflow](../.github/workflows/checks.yml). After `npm run check` passes, `npm run build:cloud` builds the real-data atlas and adds the Pages Function, routing, headers and a [top-level 404 page](https://developers.cloudflare.com/pages/configuration/serving-pages/) to `dist/`. Missing workers must return 404. HTML cached under a JavaScript URL can otherwise leave the globe empty even with a healthy API.

The cloud build needs network access to the public GitHub release. It verifies the latest snapshot (or its predecessor during publication) and packages a compressed copy under `dist/catalog/`. If neither validates the build fails before upload. It never copies the provider cache. With Playwright Chromium installed, `npm run verify:cloud` tests the public-only artifact against a cached HTML worker response, a reload, a missing manifest, damaged snapshot bytes and a temporary loss of all sources. This check gates upload. The longer Playwright suite runs in parallel with deployment. Pull requests, tags and other branches cannot publish.

The `production` GitHub environment allows only the `main` branch. It holds the `CLOUDFLARE_ACCOUNT_ID` variable and the `CLOUDFLARE_API_TOKEN` secret. For rotation, use [Pages Edit on the hosting account](https://developers.cloudflare.com/pages/how-to/use-direct-upload-with-continuous-integration/), replace the environment secret and verify the next deployment before revoking the old token. This permission covers every Pages project on that account. Only the Wrangler upload step receives the token.

Deployments run one at a time. The job checks the head of `main` before publishing to `leotogeo` to avoid rolling back to an older commit on a rerun. It compares [the live revision](https://leotogeo.space/revision.txt) with the commit, verifies both worker URLs and the backup against the build, checks a missing script returns 404 and downloads the snapshot named by [the public manifest](https://leotogeo.space/api/manifest). To restore an earlier release, revert the unwanted change on `main`. For an emergency rollback use the project's Deployments tab, then reconcile `main` before the next push.

The [catalog workflow](https://github.com/MohamadAlsyouf/LEO-intelligence-platform/actions/workflows/catalog.yml) runs on pushes to `main` and is scheduled at minutes 13 and 43. Scheduled runs can be delayed. The hosted runner restores the update ledger and enforces the 2-hour GP, 6-hour SatTrack and 12-hour SATCAT intervals. A SatTrack outage can still publish validated CelesTrak updates with a retained supplement. A CelesTrak stop still requires review. Only validated compressed snapshots and publication metadata go into the release.

Each regular page load checks the manifest with caching disabled, even with background checks turned off. If the ID matches a stored edition the worker revalidates its bytes. If startup fails the atlas tries the browser and deployment copies newest first, verifies each, then retries the API with increasing delays up to one minute. Connecting to the network also triggers a check. Existing scenes stay usable during downloads. Saved links target a specific edition. If that edition is unavailable on startup the atlas explains the substitution and opens the current catalog without applying the linked scene. Data sources shows the publication time and the individual retrieval times.

If the data stops advancing, check the last workflow and the timestamps on the source panel. A failed job leaves the previous publication available. Investigate a provider stop before using **Run workflow** with the resume option. For a disabled schedule, re-enable the workflow and run it once. [GitHub may disable scheduled jobs](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/disable-and-enable-workflows) after 60 days without repository activity. The [Pages Functions free allowance](https://developers.cloudflare.com/pages/functions/pricing/) is shared with other Workers on the account.

## Single-host alternative

To run the Node backend and frontend on one machine, follow the steps below.

### Start with real orbital data

Set `VITE_PUBLIC_CATALOG_ONLY=1` when running `npm run build` to open the public catalog directly. This build disables the synthetic demo and benchmark populations. If the service and verified browser cache are both unavailable, the atlas offers a retry. Historical ISS replay and private file imports remain available by explicit selection.

Check that `/api/manifest` returns a public edition with a positive `valid` count and that its snapshot opens before routing traffic. The build flag controls the browser only. The server still needs a populated catalog or a working provider. Run local development and the regular offline test suite with the flag unset.

### Build and configure

1. Use one host with Node from [.nvmrc](../.nvmrc), npm 10.9.0 and a single persistent local volume per provider egress. Run `npm ci` and `npm run check`. Preserve the lockfile and the entire validated release. Run the production web service with `npm run preview` from that release. It uses Node and tsx, serves `dist/` and owns the cache API. The production server listens on the loopback addresses `127.0.0.1` and, where available, `::1`. The default port is 4173. Set `PORT` to change both listeners. They share a single refresh process.
2. Keep the catalog volume outside every served or versioned directory. Set `LEO_TO_GEO_CACHE_DIR` to its absolute path. Restrict access to the service account. Retain the update ledger, staged data, lock and publication history together. The cache locking mechanism assumes local filesystem semantics and one PID namespace. Startup automatically reclaims a confirmed dead local writer and checks the next eligible update. Keep all writers on this version while sharing a cache. Avoid autoscaling independent pollers behind one network address.
3. Review [data rights and provider settings](providers.md) before enabling external display. Give the server only the necessary outbound HTTPS access. No secrets belong in client build variables. For local configuration, copy the [environment template](../server/.env.example) to `.env` in the repository root before launch. `LEO_TO_GEO_OFFLINE=1` and CI disable the provider. `LEO_TO_GEO_CACHE_ONLY=1` serves retained data without ingestion. These modes are useful for staging and rollback.
4. For a separately authorized deployment, place an HTTPS reverse proxy on the same host. Set `LEO_TO_GEO_ORIGIN` to its exact public origin with no trailing slash. Preserve that Host and the browser Origin header. Reject other hostnames, avoid wildcard CORS and do not cache the API at a shared proxy. HTTP to the application remains local loopback. Do not expose the Vite development server. Keep transport logs free of sensitive headers.

## Upgrade an existing installation

Use the `LEO_TO_GEO_` prefix for application variables in your environment and launch scripts. Check [the example configuration](../server/.env.example) before restarting, especially the offline, cache directory and origin settings. Keep the existing cache directory and browser origin. Saved views still open, and the app reads existing profiles, study progress and validated offline catalogs on that origin.

## Verify and recover

- Check `GET /api/manifest` for a response with a publication or an explicit reason for its absence. Inspect `status`, `refreshing`, coverage and the UTC timestamps. This endpoint does not start ingestion. Test the content ID it returns via `GET /api/snapshots/<id>`. The optional saved-edition lookup uses `GET /api/editions` on loopback only. When a public reverse-proxy origin is configured, the production service disables history even on its direct loopback port. Unknown routes return 404. Only GET and HEAD are served.
- Vite assets use immutable content hashes. The entry document and maps revalidate. Snapshot responses are private, immutable for two hours and addressable by content ID. Manifest responses use no-store. A new publication changes the ID atomically. An open, interacted-with view offers the new edition instead of silently switching. Browser refresh only checks LEO to GEO.
- Replace web releases as a unit. Retain the prior bundle, Node runtime, service code, configuration and any still-referenced hashed assets for open clients. Stop the old writer gracefully between ingest checks. Start the new release in cache-only mode, verify the manifest, a real snapshot, local demo and browser readiness, then restore the one authorized writer.
- To roll back, stop the new release and restart the previous compatible release against the same persistent volume in cache-only mode. Check prior snapshot readability and the update ledger before reenabling ingestion. Preserve all newer request markers and pauses even if a cached publication must be recovered. If an operator stop is active, follow the documented diagnosis and manual resume procedure.
- A static host can serve the bundle plus an approved prebuilt publication at the same two paths. The host must also enforce applicable access and cache policy. With no manifest it opens the deterministic demo. Never publish private caches or licensed data by copying the server directory. Tenant identities, hidden credentials and radar feeds have no supported static path.

## Local verification boundary

The test jobs use read-only repository access and offline fixtures. Browser projects run serially with Playwright. Where graphics drivers lack context loss support the corresponding test reports a skip. The [local browser matrix](acceptance.md) and [performance measurements](performance.md) describe the machine that produced them. Check the [Actions history](https://github.com/MohamadAlsyouf/LEO-intelligence-platform/actions/workflows/checks.yml) for a specific revision.
