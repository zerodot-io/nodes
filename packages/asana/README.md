# @zerodot/asana

Asana node package for zerodot.

## Credentials

- **Asana Personal Access Token**: create a PAT in Asana under **My Settings > Apps > Developer apps**.
- **Asana OAuth2**: configure an OAuth app in Asana and connect your account. Default scopes: `tasks:read tasks:write projects:read projects:write workspaces:read users:read`.

Both credentials are tested with `GET /users/me?opt_fields=gid,name`.

## Operations

- **Task**: Create, Get, Update, Get Many
- **Project**: Create, Get, Update, Get Many
- **Workspace**: Get Many
- **User**: Get, Get Many

## Notes

- Asana API base URL: `https://app.asana.com/api/1.0`
- Write requests are sent as `{ "data": { ... } }`.
- Task Get Many requires either a project ID, or an assignee and a workspace.
- Project Get Many lists projects in a workspace.
- Get Many operations support `limit`, `returnAll`, and pagination via `next_page.offset`.
- `optFields` maps to Asana `opt_fields` for compact or expanded responses.
- Rate limit responses (`429`) are retried using `Retry-After`.
