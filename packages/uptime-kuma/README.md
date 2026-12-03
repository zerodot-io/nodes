# @zerodot/uptime-kuma

Uptime Kuma node package for zerodot.

## Credential

Create an **Uptime Kuma server** credential with your instance URL.

- **Instance URL**: the base URL of your Uptime Kuma instance, for example `https://status.example.com`.
- No API key or password is required. This node uses public Uptime Kuma HTTP endpoints.

## Operations

- **Status Page**: Get, Get Heartbeat
- **Push**: Send

## Notes

- Uptime Kuma's primary management API is Socket.IO, not REST. This package intentionally supports the public REST endpoints that work cleanly:
  - `GET /api/status-page/{slug}` for public status page data
  - `GET /api/status-page/heartbeat/{slug}` for public heartbeat data
  - `GET /api/push/{pushToken}` for Push monitor heartbeats
- **Get** and **Get Heartbeat** require a public status page slug.
- **Send** requires a Push monitor token from Uptime Kuma. The token is sent in the request URL to Uptime Kuma, but it is redacted from node error messages.
