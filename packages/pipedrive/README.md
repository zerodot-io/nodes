# @zerodot/pipedrive

Pipedrive node package for zerodot.

## Credential

Create a **Pipedrive API Token** credential with:

- **API Token**: Your Pipedrive API token from **Settings > Personal preferences > API**
- **Company Domain** (optional): Your company domain, for example `acme` or `acme.pipedrive.com`. Defaults to `https://api.pipedrive.com`.

## Operations

- **Deal**: Create, Get, Get Many, Update, Delete, Search
- **Person**: Create, Get, Get Many, Update, Delete, Search
- **Organization**: Create, Get, Get Many, Update, Delete, Search
- **Activity**: Create, Get, Get Many, Update, Delete
- **Note**: Create, Get, Get Many, Update, Delete
- **Lead**: Create, Get, Get Many, Update, Delete, Search

## Notes

- This node uses Pipedrive API v1 and v2 endpoints on the same host, depending on the resource.
- `Get Many` supports **Return All** and handles both v2 cursor pagination and v1 offset pagination.
- Lead IDs are UUID strings; deal, person, organization, activity, and note IDs are numeric.
- The package icon is a temporary fallback SVG; replace it with the official Pipedrive icon when available.

