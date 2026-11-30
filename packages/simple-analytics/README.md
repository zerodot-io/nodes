# @zerodot/simple-analytics

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/simple-analytics/simple-analytics.svg" alt="Simple Analytics logo" width="48" height="48">

Read page view stats and events, export raw data points, and list or add websites with Simple Analytics. Use it for privacy friendly web analytics in a workflow.

## Install

In zerodot, go to **System > Nodes** and install **Simple Analytics**.

Manual: install `@zerodot/simple-analytics` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### Simple Analytics (`simpleAnalytics.api`)

- **Stats**: get stats, get event totals
- **Export**: export data points
- **Website**: get many, add

**Get Stats** calls the Stats API (version 6). Set **Fields** to choose the data, such as `pageviews`, `visitors`, `histogram`, or `pages`. Use **Start**, **End**, **Time Zone**, **Interval**, and **Limit** to shape the answer. **Filters** narrow the data by page, country, referrer, UTM values, browser, OS, device type, or metadata. Set **Path** to get the data of one page.

**Get Event Totals** returns the total of each event. Use `*` for all events.

**Export Data Points** calls the Export API. Choose pageviews, events, or all. Set **Fields** to choose the columns. The formats are `json`, `ndjson`, `csv`, `csv-excel`, and `tsv`. The text formats give one `text` value. The binary formats `parquet` and `avro` are not in this node.

The Stats API and the Export API have no pages. The Stats API limit is 1000 items for each field.

When Simple Analytics gives an error, the node fails with the message, a short help text, and the error code. A rate limit (HTTP 429) gives the time to wait from `Retry-After`.

The node does not cover the Tools API and the MCP server. They use a token from a login, not an API key.

There is no trigger. Simple Analytics has no webhooks.

## Credential

**Simple Analytics API key** (`simpleAnalytics.apiKey`): `apiKey` and `userId`, from the account settings of Simple Analytics. The Admin API (websites) needs both. The **Test** button reads the websites.

## License

AGPL-3.0-only
