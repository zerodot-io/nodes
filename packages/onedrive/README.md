# @zerodot/onedrive

Manage files and folders in OneDrive via Microsoft Graph.

## Credential

- **OneDrive OAuth2** (`onedrive.oauth2`): Microsoft delegated OAuth2 with `offline_access Files.ReadWrite` scopes. Configure tenant (default `common`), client ID, and client secret.

## Resources and operations

### File

- **List**: List children of a folder (`root` by default).
- **Get**: Get item metadata by item ID or root path.
- **Download**: Download file content as binary data.
- **Upload**: Upload small file content from binary input or text.
- **Delete**: Delete a file by item ID.
- **Copy**: Copy a file to a destination folder (async; returns monitor URL).
- **Move**: Move a file to a destination folder.
- **Search**: Search files from the drive root.

### Folder

- **Create**: Create a folder under a parent.
- **List**: List children of a folder.
- **Delete**: Delete a folder by item ID.

## Notes

- Uses Microsoft Graph v1.0 (`https://graph.microsoft.com/v1.0`).
- Pagination uses `@odata.nextLink`.
- Graph throttling responses (`429`/`503`) are retried using `Retry-After`.
- File copy is asynchronous in Graph; v1 returns the monitor URL and status.
