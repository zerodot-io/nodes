# @zerodot/ntfy

ntfy node package for zerodot.

## Credential

Create an **ntfy server** credential with the server URL and, for protected topics or servers, an optional access token.

- **Server URL** defaults to `https://ntfy.sh`.
- **Access Token** is optional. Provide it when the server or topic requires authentication.

## Operations

- **Message**: Publish, Get

## Notes

- Publish sends a JSON notification to the ntfy server root.
- Get fetches cached topic messages with `poll=1`.
- Tags can be provided as a comma-separated string.
