# @zerodot/yourls

YOURLS node package for zerodot.

## Credential

Create a **YOURLS API** credential with your YOURLS instance base URL and signature token.

- **Base URL**: your YOURLS site URL, for example `https://yourls.example.com` (no trailing slash required)
- **Signature**: the API signature token from your YOURLS admin interface (Tools/API tab)

## Operations

- **URL**: Shorten, Expand, Get Stats
- **Database**: Get Stats

## Notes

- The node calls `yourls-api.php` on your YOURLS instance.
- Responses are returned in JSON format.
