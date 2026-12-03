# @zerodot/bitwarden

Bitwarden node package for zerodot.

## Credential

Create a **Bitwarden OAuth2 client credentials** credential with:

- **Client ID** and **Client Secret** from the organization Admin Console under **Settings > Organization info > API key**.
- Optional **API Base URL** for self-hosted or EU cloud instances. Defaults to `https://api.bitwarden.com`.
- Optional **Identity Base URL** for self-hosted or EU cloud instances. Defaults to `https://identity.bitwarden.com`.

## Operations

- **Collection**: List, Get
- **Member**: List
- **Group**: List
- **Event**: List

## Notes

- Uses the Bitwarden Public API with OAuth2 client credentials (`scope=api.organization`).
- Access tokens are fetched from the identity endpoint and used as Bearer tokens for API requests.
- List operations support an optional continuation token for pagination.
- Event listing supports optional `start` and `end` ISO 8601 timestamps.
