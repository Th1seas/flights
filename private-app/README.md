# Private FlightWatch — staged MVP

This is additive, not deployed. The existing public GitHub Pages app and daily workflow still work. Do not activate two schedules or expose the private database publicly.

## What changes
- A mobile-friendly, shared watchlist. Add an exact flight with airport codes, departure date and flight number; edit trip grouping, target total and estimated additional baggage cost; stop tracking while retaining history.
- Six distinct route/date searches per day (up to 30 individual flights). Flights sharing a route/date use one result set. The existing 200-search free allowance guard is reused. No extra searches just for opening the page.
- Current and previous usable fare, estimated total, budget, usable history and Book / Wait / Verify recommendations. "Book" just means within the target budget; it is not automated booking or a price prediction.
- A single daily dashboard summary. Notifications outside the dashboard and link parsing are intentionally deferred.
- Database read/write stays private; GitHub workflow logs contain counts only.

## Deployment and account requirements (no charges)
1. Use a Cloudflare Workers Free account. Create one D1 database named flightwatch-private. Apply schema.sql, e.g. through the D1 dashboard or Wrangler. Do not select any paid plan.
2. Copy wrangler.example.jsonc to wrangler.jsonc, substitute the actual D1 ID, and deploy worker.mjs with dashboard.mjs through Wrangler. The Worker serves the HTML directly, without static-asset routing.
3. Use a randomly generated shared password of at least 24 characters. Keep it in a password manager and set FLIGHTWATCH_PASSWORD via a GitHub Actions secret and a Cloudflare secret_text binding. No Zero Trust or payment details are needed. The Worker issues HTTPS-only signed cookies expiring after 14 days; rotating the password invalidates all sessions. The LOGIN_LIMITER binding limits login attempts. No secret in source control or HTTP URLs. Test signed-out API access is denied and authorized access works before storing personal trips.
4. Create a Cloudflare API token limited to D1 read/write for the relevant Cloudflare account (no zone, billing, or broad account permissions). Use GitHub Actions repo secrets CF_ACCOUNT_ID and CF_D1_TOKEN; the database ID is discovered by its dedicated name (CF_DATABASE_ID remains an optional override). Existing SERPAPI_KEY stays in GitHub; do not copy it to client code. Use a separate account if necessary to scope D1 permission.
5. Add a fictional test flight and validate the frontend/database using local or staged data; delete/archive the test. Use the private dashboard to choose real exact flights. Optionally run import_history.py with the scoped token to import matching legacy observations; earliest raw history remains in the legacy repository. It does not import unselected flights.
6. Only after the new private dashboard and scheduled transport work, replace the current workflow with check-private.yml.example (same daily schedule). Do not run both workflows. Make the old GitHub repository private after confirming the old public Pages site can be withdrawn; free GitHub Pages requires a public repo. Changing repository visibility cannot undo earlier exposure. Never place new travel plans in repo files or public GitHub issues. Ensure existing public Pages site is unpublished at cutover.
7. Test a real scheduled check and verify exact airline prices separately before trusting the dashboard as the only source.

## Tests (no external API calls)
From repository root:
- python3 -m unittest discover -s tests
- python3 -m unittest discover -s private-app
- node --test private-app/worker.test.mjs

The Node tests use SQLite to exercise guarded CRUD and signed session authentication; production authentication and Cloudflare D1 binding still need a live smoke test. The Python tests use fictional flights and an in-memory database.
