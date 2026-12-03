# @zerodot/clickup

ClickUp node package for zerodot.

## Credential

Create a **ClickUp API token** credential with a personal API token or OAuth access token from ClickUp.

- **Personal API tokens** can be created in ClickUp under **Settings > Apps**.
- **OAuth access tokens** are also supported.

## Operations

- **Task**: Create, Get, Get Many, Update, Delete
- **List**: Get, Get All
- **Space**: Get All
- **Folder**: Get All

## Notes

- ClickUp API base URL: `https://api.clickup.com/api/v2`
- Task create and list operations require a list ID.
- List Get All uses a folder ID when provided, otherwise it uses the space ID for folderless lists.
- Space Get All requires a workspace (team) ID.
