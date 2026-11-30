# @zerodot/umami

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/umami/umami.svg" alt="Umami logo" width="48" height="48">

Read website analytics, manage websites, teams, goals, funnels, links, and pixels, and send events with Umami Cloud or a self-hosted Umami server. Use it to feed analytics into a workflow.

## Install

In zerodot, go to **System > Nodes** and install **Umami**.

Manual: install `@zerodot/umami` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### Umami (`umami.api`)

- **Website**: get many, get, create, update, delete, reset, transfer, get charts, get date range, get values, export
- **Website Stats**: get stats, get pageviews, get metrics, get expanded metrics, get breakdown, get UTM metrics, get active
- **Event**: get many, get series, get stats
- **Event Data**: get many, get, get events, get fields, get properties, get stats, get values, get pivot, get array series, get date series, get numeric series, get numeric stats, get property series
- **Session**: get many, get, delete, get stats, get weekly, get activity, get properties, get replays
- **Session Data**: get pivot, get array series, get date series, get numeric series, get numeric stats, get properties, get property series, get stats, get values
- **Report**: get funnel, get goal, get journey, get retention, get attribution, get revenue chart, get revenue metrics, get revenue sessions, get revenue stats, get performance chart, get performance metrics, get performance stats, get heatmap
- **Funnel**: get many, get, create, update, delete, get stats, get breakdown, get chart, get times
- **Goal**: get many, get, create, update, delete, get stats, get breakdown, get chart, get summary
- **Segment or Cohort**: get many, get, create, update, delete
- **Annotation**: get many, get, create, update, delete
- **Error**: get many, get, update, get stats, get values, get events, get event, get issue values
- **Session Replay**: get many, get, get saved, is saved, save, get recorder settings
- **Link**: get many, get, create, update, delete, get charts
- **Pixel**: get many, get, create, update, delete, get charts
- **Realtime**: get
- **User**: get, create, update, delete, get teams, get websites
- **Team**: get many, get, create, update, delete, join, get users, get user, add user, update user, remove user, get websites, get links, get pixels
- **Me**: get, get teams, get websites, get API keys, create API key, delete API key, update password
- **Send Data**: pageview, event, identify, batch, record

Stats calls take a **Date Range** (`startAt` and `endAt` in milliseconds, or `period`, `unit`, `timezone`, `compare`) and **Filters** (path, referrer, browser, country, UTM values, segment, and more). The field names are the same as the Umami API parameters.

A list can return all items (at most 5000) or a limit. Lists with pages use `page` and `pageSize`. Other calls give one answer. Ranked metrics use **Limit** and **Offset** of the API.

Send Data does not need a credential key. It uses the send address of Umami. In **User Agent**, you can set the browser agent. Umami drops requests that do not have a browser agent. Pageview and Event use `/api/send`. Batch uses `/api/batch`.

When Umami gives an error, the node fails with the message, a short help text, and the error code. A rate limit (HTTP 429) gives the time to wait from `Retry-After`.

These API areas are not in the node: admin calls, two-factor setup, sign-in and sign-out, shares, boards, the dashboard, single sign-on, subscription details, the heartbeat, and the telemetry script.

There is no trigger. Umami has no webhooks.

## Credential

**Umami** (`umami.account`):

- **Type**: `cloud` or `selfHosted`.
- **Umami Cloud**: `apiKey`, from the API keys page of Umami Cloud. The node calls `https://api.umami.is/v1` and sends the key in the `x-umami-api-key` header.
- **Self-hosted**: `baseUrl` of your server, and an `apiKey` (sent as a bearer token), or a `username` and a `password`. With a user name, the node calls `POST /api/auth/login` and uses the token. It logs in again when the token is old. A user with two-factor sign-in must use an API key.

The **Test** button reads the account (`/me`).

## License

AGPL-3.0-only
