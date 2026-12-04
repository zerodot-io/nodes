# @zerodot/firecrawl

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/firecrawl/firecrawl.svg" alt="Firecrawl logo" width="48" height="48">

Scrape a page, crawl a website, map its URLs, and search the web with Firecrawl. Connect with a Firecrawl API key.

## Install

In zerodot, go to **System > Nodes** and install **Firecrawl**.

Manual: install `@zerodot/firecrawl` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### Firecrawl (`firecrawl.api`)

- **Scrape**: scrape URL
- **Crawl**: create, get status
- **Map**: map URLs
- **Search**: search

**Scrape URL.** Set **URL**. It is required. **Formats** is a list of `markdown`, `html`, `rawHtml`, and `links`. The default is `markdown`. **Only Main Content** is on by default. It removes navigation, headers, footers, and other parts that are not the main content. **Wait For (ms)** waits before the page is read. **Timeout (ms)** is sent to Firecrawl as the timeout of the scrape.

**Crawl create.** Set **URL**. It is required. **Limit** sets the most pages. **Max Discovery Depth** sets the most link levels from the start URL. **Sitemap** is `include`, `skip`, or `only`. The node starts the crawl and returns the answer of Firecrawl, which has the crawl `id`.

**Poll Until Done** (off by default) waits for the crawl to finish, in the same run. **Poll Interval (ms)** sets the time between checks, from 250 to 60000. The default is 2000. The node checks the status up to 60 times and waits at most 120 seconds in total. If the crawl does not finish in that time, the node stops with an error that names the last status. If the crawl fails or is cancelled, the node stops with an error.

**Crawl get status.** Set **Crawl ID** to the `id` of a crawl. It is required. The node gets the status. If Firecrawl sends a `next` link, the node follows it and adds all the pages to `data`. It follows at most 50 `next` links. If there are more, the node stops with an error. A `next` link on another host is also an error. A **Base URL** with a sub-path works with `next` links that include the sub-path or leave it out. The output has `next: null`, and all pages are in `data`.

**Map URLs.** Set **URL**. It is required. The output is the answer of Firecrawl.

- **Search** filters the URLs by a text term.
- **Sitemap** works as in Crawl create.
- **Include Subdomains** adds URLs from subdomains.
- **Ignore Query Parameters** treats URLs that differ only by query parameters as one URL.
- **Limit** sets the most URLs.

**Search.** Set **Query**. It is required. **Sources** is a list of `web`, `images`, and `news`. The default is `web`. **Country** is a country code, for example `us`. **Limit** sets the most results. **Timeout (ms)** is sent to Firecrawl as the timeout of the search.

**Output.** Each operation gives the answer of Firecrawl as it is. The node does not change the shape of the answer, except for crawl get status and Poll Until Done, which merge the pages into `data`.

**Binary data.** The node does not read or write binary data.

**Destructive operations.** The node has no operation that deletes or changes data in Firecrawl. A crawl job runs on the Firecrawl side until it ends.

**Timeout and retries.** **Request Timeout (ms)** is the time for each request to Firecrawl. The default is 30000, and the range is 1 to 300000. Redirects are an error. On HTTP 429, the node waits and tries again, up to five tries in all. It uses the `Retry-After` header when Firecrawl sends it, up to 30 seconds. Without that header, it waits 1, 2, 4, and then 8 seconds. Other errors are not retried.

**Errors.** An error has the Firecrawl message, the status code, and a short hint for the status. It also has the error code and the job ID when Firecrawl sends them. The message does not include the API key. An answer with `success: false` is an error, also when the HTTP status is 200.

## Credentials

### Firecrawl API (`firecrawl.api`)

- **API Key** (secret): your Firecrawl API key. Keys usually start with `fc-`.
- **Base URL**: the API base URL. The default is `https://api.firecrawl.dev`.

The node sends the key as a `Bearer` token in the `authorization` header. The credential test calls the queue status endpoint, with a timeout of 10 seconds.

Setup:

1. Sign in to Firecrawl.
2. Open the dashboard and copy an API key.
3. In zerodot, create a **Firecrawl API** credential. Paste the key into **API Key**.
4. Leave **Base URL** empty, or set it to another Firecrawl API base URL.
5. Run the credential test.

## License

AGPL-3.0-only
