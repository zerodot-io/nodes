# @zerodot/pushover

Pushover node package for zerodot.

## Credential

Create a **Pushover API** credential with:

- **API Token**: your Pushover application API token
- **User Key**: your Pushover user or group key

## Operations

- **Message**: Send
- **User**: Validate
- **Receipt**: Get, Cancel

## Notes

- Pushover API base URL: `https://api.pushover.net/1`
- Requests use HTTPS with form-encoded POST bodies and query parameters for GET requests.
- Authentication is sent as `token` and `user` request parameters, not Authorization headers.
- Emergency priority messages (`priority=2`) require `retry` (>= 30 seconds) and `expire` (<= 10800 seconds) and return a receipt.
- `html` and `monospace` formatting are mutually exclusive.
