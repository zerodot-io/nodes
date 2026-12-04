# @zerodot/klaviyo

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/klaviyo/klaviyo.svg" alt="Klaviyo logo" width="48" height="48">

Manage profiles, lists, events, and campaigns in Klaviyo.

## Install

In zerodot, go to **System > Nodes** and install **Klaviyo**.

Manual: install `@zerodot/klaviyo` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### Klaviyo (`klaviyo.api`)

- **Profile**: get many, get, create, update
- **List**: get many, get, create, add profiles, remove profiles
- **Event**: create, get many, get
- **Campaign**: get many, get (read only)

Profiles can be created or updated with email, phone number, external ID, name, organization, title, image, and custom properties. List relationship operations take comma-separated profile IDs and return success when Klaviyo accepts the change.

Event creation needs a metric name and a profile email or profile ID. It can include a value, time, unique ID, and custom properties. Klaviyo may accept the event with an empty response body.

Campaign **Get Many** needs a channel filter (`email`, `sms`, or `mobile_push`) because the Klaviyo campaigns endpoint requires it.

List operations follow Klaviyo cursor pagination (`links.next`). **Return All** collects up to 5000 items; otherwise **Limit** controls the page size and result count.

When Klaviyo gives an error, the node fails with the JSON:API error title, detail, and source. A rate limit (HTTP 429) includes the `Retry-After` wait time when Klaviyo sends it.

## Credential

**Klaviyo Private Key** (`klaviyo.privateKey`): `apiKey` from **Settings > API keys > Private API keys**. The key is secret. `revision` sets the Klaviyo API revision header and defaults to `2026-10-15`.

The **Test** button calls `GET /api/lists?page[size]=1`.

## License

AGPL-3.0-only
