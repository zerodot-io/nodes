# @zerodot/uptime-kuma

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/uptime-kuma/uptime-kuma.svg" alt="Uptime Kuma logo" width="48" height="48">

Read public status pages and send heartbeats to Push monitors in Uptime Kuma. The node calls the public HTTP endpoints of your Uptime Kuma instance. It needs no API key. The management API of Uptime Kuma uses Socket.IO. This node does not use it, so it cannot list or change monitors or notifications.

## Install

In zerodot, go to **System > Nodes** and install **Uptime Kuma**.

Manual: install `@zerodot/uptime-kuma` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### Uptime Kuma (`uptime-kuma.api`)

- **Status Page**: Get, Get Heartbeat
- **Push**: Send

### Behavior notes

- **Status Page Get and Get Heartbeat.** **Slug** is required. Use the slug from the URL of the status page. Get calls `GET /api/status-page/{slug}`. Get Heartbeat calls `GET /api/status-page/heartbeat/{slug}`.
- **Push Send.** **Push Token** is required. Use the token from the Push monitor URL in Uptime Kuma. The node calls `GET /api/push/{pushToken}`.
- **Push fields.**
  - **Status** is `up` by default. It can also be `down`.
  - **Message** is optional. An empty message is not sent.
  - **Ping (ms)** is optional. It is a number that is 0 or more.
- **Push effect.** Send sets the status of the Push monitor in Uptime Kuma.
- **Output.** The node returns the JSON answer of Uptime Kuma. When the answer has no body, the output is `{ "success": true }`.
- **Errors.** When Uptime Kuma returns an error status, the node fails. The message has the text from Uptime Kuma and a hint. A push token is shown as `<token>` in the message. The token is never shown in full.
- **Instance URL.** The URL must start with `http://` or `https://`. Trailing slashes are removed. A path in the URL is kept, so `https://host.example.com/kuma` calls `https://host.example.com/kuma/api/...`. A final `/dashboard` or `/status/<slug>` part is removed.
- **Redirects.** A redirect makes the call fail.
- **Pagination.** None. Each run makes one call.
- **Binary data.** None.
- **Destructive operations.** None. Send changes the status of a Push monitor.
- **Timeout.** The **Timeout** setting is in milliseconds. It is 30000 by default and up to 300000.
- **Retries.** None.

## Credentials

### Uptime Kuma server (`uptime-kuma.server`)

- **Instance URL** (`baseUrl`): the base URL of your Uptime Kuma instance, for example `https://status.example.com`. This value is not secret.

The package sends no API key or password. The credential is tested with `GET /api/entry-page`, which needs no login.

The push token is not in the credential. You enter it in the **Push Token** field of the Push node. Treat it as secret.

Setup:

1. Copy the URL of your Uptime Kuma instance, for example `https://status.example.com`.
2. In zerodot, create an **Uptime Kuma server** credential. Enter the URL.
3. For the Push node, copy the push token from the Push monitor URL in Uptime Kuma. Enter it in **Push Token**.

## License

AGPL-3.0-only
