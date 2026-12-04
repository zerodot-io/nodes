# @zerodot/zendesk

Zendesk node package for zerodot.

## Credential

Create a **Zendesk API token** credential with:

- **Subdomain**: your Zendesk subdomain, for example `mycompany` from `mycompany.zendesk.com`
- **Email**: the email address of the Zendesk user that owns the API token
- **API Token**: create one in Zendesk Admin Center under **Apps and integrations > APIs > Zendesk API**

The credential test calls `GET /api/v2/users/me.json`.

## Operations

- **Ticket**: Create, Get, Update, List, Search
- **User**: Create, Get, Update, List, Search
- **Organization**: Create, Get, Update, List, Search

## Notes

- Base URL: `https://{subdomain}.zendesk.com/api/v2`
- Authentication uses Basic auth with `{email}/token:{apiToken}`.
- List operations use cursor pagination when available and can fall back to `next_page`.
- Ticket search uses the Zendesk Search API and is capped at 1,000 results.
- Rate limit responses (429) include Retry-After information and small waits are retried automatically.
