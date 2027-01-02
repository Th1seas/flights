# FlightWatch private release

A free, password-protected Worker/D1 app with **Find flights** and shared **Watchlist**.
- Search a route and date; optional return date searches each one-way leg separately. These are one-way fares, not a quoted round-trip ticket.
- One adult in economy. Rank direct first with a price/duration balance, or sort cheapest/fastest. Save exact flight itinerary using the star.
- Search results and scheduled checks share a daily route/date cache and atomic single-search lock. Verify the free SerpApi account and refuse new discovery searches that would use the reserved daily tracking quota. Cap at 200 monthly searches, with up to 6 active route/date groups and 30 favourites. No API searches on opening dashboard or changing a sort.
- GBP is the provider's source fare. The public Revolut GBP/EUR converter blocks direct server requests. A small daily Dot check records the verified publicly published quote in fx-rate.json; GitHub publishes it to D1 via the private service before the regular price refresh. Same-day observations store the quote timestamp; no conversion if source verification fails. Actual card fees and future rates may differ.
- No target budget; show price drops, rises and usable history, with suspect or stale quotes clearly marked.
- Login uses a random shared secret and signed HTTPS-only cookie, with rate limiting. No Zero Trust subscription, payment details, user emails or credentials in source.
- Daily GitHub job uses a dedicated authenticated Worker route. The service credential is derived with HMAC from the existing SERPAPI_KEY and never sent to client code. No long-lived Cloudflare D1 token required. Legacy data remains in the original repository; new private data remains in D1.

## Deployment
Use the staged branch's deploy workflow with existing GitHub secrets CF_DEPLOY_TOKEN, CF_ACCOUNT_ID, FLIGHTWATCH_PASSWORD and SERPAPI_KEY. The deployment script creates only the dedicated Worker and database, validates authentication, verifies the daily service route without searching, and checks one real discovery query. Routine deploys do not overwrite unrelated Workers. After verification, install the staged daily workflow as .github/workflows/check.yml on main, replacing the former public schedule. Do not run both schedules. Old public Pages output is not the current dashboard.
