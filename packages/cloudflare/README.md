# @zerodot/cloudflare

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/cloudflare/cloudflare.svg" alt="Cloudflare logo" width="48" height="48">

Zones and DNS records in Cloudflare. The node calls the Cloudflare API v4. It lists and gets zones. It lists, creates, updates, and deletes DNS records. Connect with a Cloudflare API token.

## Install

In zerodot, go to **System > Nodes** and install **Cloudflare**.

Manual: install `@zerodot/cloudflare` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### Cloudflare (`cloudflare.api`)

- **Zone**: list, get
- **DNS Record**: list, create, update, delete

The node has no trigger.

**List zones.** Returns one page of zones. Use **Page** and **Per Page** to choose the page. **Per Page** is 1 to 100.

**Get a zone.** Set **Zone ID** (`zoneId`). It is required.

**List DNS records.** Set **Zone ID**. It is required. Returns one page of DNS records of the zone. Use **Page** and **Per Page** to choose the page.

**Create a DNS record.** Set **Zone ID**, **Name** (`name`, for example `example.com` or `www`), **Type** (`recordType`, for example `A`, `AAAA`, `CNAME`, `TXT`, or `MX`), and **Content** (`content`, for example an IP address or hostname). All four are required. You can also set:

- **TTL** (`ttl`): time to live in seconds, at least 1. Use 1 for automatic.
- **Proxied** (`proxied`): whether Cloudflare proxies the record.

**Update a DNS record.** Set **Zone ID** and **Record ID** (`recordId`). Both are required. Then set the fields to change: **Type**, **Name**, **Content**, **TTL**, or **Proxied**. Empty fields are not sent. The node sends the change with a `PATCH` request. Only the fields you set are changed. The other fields of the record are kept.

**Delete a DNS record.** Set **Zone ID** and **Record ID**. The record is deleted. The node does not ask for a confirmation.

**Pagination.** The node does not page by itself. Each list run returns one page. Use **Page** (starting at 1) and **Per Page** (1 to 100) to read more pages.

**Output.** The output is the JSON answer of Cloudflare, for example with the fields `success` and `result`. The `result` field has the zone, the DNS record, or the list of them. If Cloudflare returns no body, the output is `{ "success": true }`. The node does not use binary data.

**Requests and limits.** Each request sends the token as a Bearer token. A redirect is an error. **Timeout** (`timeoutMs`) is the limit for each request. The default is 30000 ms. The range is 1 to 300000 ms. The node does not retry.

**Errors.** An error names the call and the HTTP status. It adds the messages from the `errors` field of Cloudflare, when Cloudflare sends them. For 401, 403, 404, and 429 it adds a short hint. The error never includes the API token.

## Credentials

### Cloudflare API token (`cloudflare.apiToken`)

- **API Token** (`apiToken`), required, secret. An API token from the Cloudflare dashboard.

The node does not check the permissions of the token. Create the token with the permissions that the operations need. Testing the credential calls the token verify endpoint of Cloudflare.

Setup:

1. In the Cloudflare dashboard, create an API token with the permissions you need.
2. Copy the token.
3. In zerodot, create a **Cloudflare API token** credential. Paste the token into **API Token**.
4. Test the credential.

## License

AGPL-3.0-only
