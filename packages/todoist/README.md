# @zerodot/todoist

Todoist node package for zerodot.

## Credential

Create a **Todoist API Token** credential with an API token from Todoist.

- API tokens can be found in Todoist under **Settings > Integrations > Developer**.

## Operations

- **Task**: Get Many, Get, Create, Update, Close, Reopen, Move, Delete
- **Project**: Get Many, Get, Create, Update, Delete
- **Section**: Get Many, Get, Create, Update, Delete
- **Label**: Get Many, Get, Create, Update, Delete
- **Comment**: Get Many, Get, Create, Update, Delete

## Notes

- Todoist API base URL: `https://api.todoist.com`
- This package uses Todoist API v1 endpoints under `/api/v1/...`.
- IDs are opaque strings.
- Paginated list endpoints return `{ results: [...], next_cursor: string | null }`. Use `cursor` and `limit` (1-200) to page through results.
- Task, project, section, label, and comment updates use POST requests and only send fields you provide. Task label updates replace the full label list.
- Task move requires exactly one destination: `projectId`, `sectionId`, or `parentId`.
- Comment get many/create requires exactly one of `taskId` or `projectId`.
- Close, reopen, and delete operations return `{ success: true }` when Todoist responds with no content.

