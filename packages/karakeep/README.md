# @zerodot/karakeep

Karakeep node package for zerodot.

## Credential

Create a **Karakeep API** credential with:

- **Base URL**: Your self-hosted Karakeep API base URL, for example `https://karakeep.example.com/api/v1`
- **API Key**: A Karakeep API key

The credential is tested with `GET /users/me`.

## Operations

- **Bookmark**: List, Search, Get, Create, Delete
- **List**: List, Create, Get Bookmarks, Add Bookmark, Remove Bookmark
- **Tag**: List, Attach to Bookmark, Detach from Bookmark

## Notes

- Karakeep is self-hosted; the Base URL must point to your instance API (including `/api/v1`).
- Bookmark Create supports link and text bookmarks. Karakeep may return `200` for an existing bookmark or `201` for a new one; both are treated as success.
- List, Search, Get Bookmarks, and List Tags use cursor pagination. Enable **Return All** to collect every page, or use **Cursor** to fetch a specific page.
- Tag attach/detach accepts tag names or IDs prefixed with `id:` (one per line or comma-separated).
