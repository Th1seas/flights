# FlightWatch

A small daily flight-fare tracker, using SerpApi and GitHub Actions. It keeps existing raw fare history; suspicious estimates are separated from the usable range.

## Daily operation
- One scheduled check at 06:17 UTC; each route/date combination is checked at most once per successful UTC day.
- A free-account budget check caps searches at 200 per billing month, reserving 50 of a 250-search allowance. If the free plan or remaining credits cannot be verified, it stops rather than consumes paid credit.
- Dashboard data is committed independently of the Pages deployment step. A failed deployment does not erase the saved prices. Do not treat older dashboard prices as live.
- The display excludes suspicious prices (>= £2,000 or more than 5x a recent baseline by over £300) from usable statistics while preserving raw observations. This is a conservative review flag, not proof that the fare was wrong. Always verify on airline websites.
- Price lows are reported in the run summary without creating public issues. No machine-learning prediction is provided.

## Verification
`python3 -m unittest discover -s tests` uses entirely fictional flights and does not make API requests.
Live verification requires the existing GitHub repository secret `SERPAPI_KEY`, a free SerpApi plan and GitHub Pages configured to deploy using GitHub Actions.

## Privacy
The current static GitHub Pages architecture and public repository do not provide authentication. Do not add personal travel dates, identities, or secrets to public files, commits, issues or logs. Local browser favourites and bag fees do not sync across devices. A private authenticated dashboard and persistence should be the next architecture step; converting this public repository to private may disable free GitHub Pages, so migration must be planned before switching visibility. Making a repository private cannot undo previous public exposure.
