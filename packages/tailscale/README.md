# @zerodot/tailscale

Tailscale node package for zerodot.

## Credential

Create a **Tailscale API key** credential with an API access token and the tailnet to manage.

- **API key**: create an API access token in the [Tailscale admin console](https://login.tailscale.com/admin/settings/keys).
- **Tailnet**: the tailnet name or ID. Use `-` for the default tailnet of the API key.

## Operations

- **Device**: List, Get, Authorize, Delete
- **DNS**: Get Nameservers

## Notes

- Tailscale API base URL: `https://api.tailscale.com/api/v2`
- Device authorize marks a device as authorized for tailnets that require device approval.
- DNS Get Nameservers returns the global DNS nameservers for the configured tailnet.
