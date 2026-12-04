# @zerodot/pihole

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/pihole/pihole.svg" alt="Pi-hole logo" width="48" height="48">

Monitor and control a Pi-hole with its v6 API. Get the summary stats and the recently blocked domains. Check, enable, or disable blocking. Read recent entries of the query log. The node has no trigger.

## Install

In zerodot, go to **System > Nodes** and install **Pi-hole**.

Manual: install `@zerodot/pihole` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### Pi-hole (`pihole.api`)

- **Stats**: get summary, get recent blocked
- **Blocking**: get status, enable, disable
- **Queries**: get recent

**Count.** For get recent blocked, **Count** sets the number of domains, from 1 to 100. Leave it empty to send no count.

**Timer.** For disable, **Timer (seconds)** sets how many seconds blocking stays off. Pi-hole turns blocking on again after that time. Leave it empty to turn blocking off without a timer. The value must be at least 1.

**Length.** For get recent queries, **Length** sets the number of queries, from 1 to 10000. Leave it empty to send no length, so Pi-hole uses its own default.

**Output.** The node returns the JSON answer of Pi-hole. If the answer is a list, the output is `{ "value": [...] }`. If Pi-hole sends no body, the output is `{ "success": true }`.

**Sessions.** Each run first logs in with the password (`POST /api/auth`). It sends the session ID in the `X-FTL-SID` header. After the call, the node ends the session with `DELETE /api/auth`, even when the call fails. A failed logout is ignored. The credential test also logs in and out.

**Destructive operations.** Disable turns off blocking on the Pi-hole. Enable turns it on again.

**Pagination.** The node makes one request per run. It does not page.

**Limits and retries.** Each call has a timeout (**timeoutMs**, 30000 by default, up to 300000). The node does not retry. For an error, the text shows the HTTP status and the Pi-hole message. For 400, 401, 403, 404, and 429, it also gives a short hint. The error text never includes the password or the session ID. A redirect from Pi-hole is an error.

## Credentials

- **Pi-hole API** (`pihole.api`).
  - **Base URL** (`baseUrl`): the address of your Pi-hole web interface, for example `http://pi.hole`. It must start with `http://` or `https://`. A trailing slash is removed. A path in the address is kept, so `http://host/pihole` calls `http://host/pihole/api/...`. A final `/admin` or `/api` part is removed, so `http://pi.hole/admin` calls `http://pi.hole/api/...`.
  - **Password** (`password`): the Pi-hole password or an app password. Secret.

  The credential test logs in to the Pi-hole API. No scopes are used.

  Setup:
  1. Find the address of your Pi-hole web interface, for example `http://pi.hole`.
  2. Get the Pi-hole password, or create an app password in **Settings > Web interface / API** (Pi-hole v6).
  3. In zerodot, open the Pi-hole API credential.
  4. Enter the base URL and the password.
  5. Run the credential test.

## License

AGPL-3.0-only
