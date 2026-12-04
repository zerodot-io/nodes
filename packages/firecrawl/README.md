# @zerodot/firecrawl

Firecrawl node package for zerodot.

## Credential

Create a **Firecrawl API** credential with your Firecrawl API key.

- API keys are available in the Firecrawl dashboard and usually start with `fc-`.
- The default base URL is `https://api.firecrawl.dev`. Set **Base URL** only if you use a compatible self-hosted endpoint.

## Operations

- **Scrape**: Scrape URL
- **Crawl**: Create, Get Status
- **Map**: Map URLs
- **Search**: Search

## Notes

- Uses Firecrawl v2 endpoints under `https://api.firecrawl.dev`.
- Authentication uses `Authorization: Bearer <apiKey>`.
- **Crawl Create** can optionally poll until the crawl completes and follow paginated `next` result URLs.
- **Crawl Get Status** follows paginated `next` result URLs to return all collected data.
- Polling is capped to avoid unbounded runs.
- Rate limit responses (`429`) are retried using `Retry-After` when available.
