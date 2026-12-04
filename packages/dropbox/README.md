# @zerodot/dropbox

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/dropbox/dropbox.svg" alt="Dropbox logo" width="48" height="48">

Manage files and folders in Dropbox. List, get metadata, download, upload, search, copy, move, and delete files, and create, list, or delete folders.

## Install

In zerodot, go to **System > Nodes** and install **Dropbox**.

Manual: install `@zerodot/dropbox` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Node

### Dropbox (`dropbox.api`)

- **File**: list, get metadata, download, upload, delete, copy, move, search
- **Folder**: create, list, delete

Paths can be a Dropbox path like `/Documents/file.txt` or an ID like `id:...`. For list operations, an empty path means the root folder.

- **List**: lists entries in a folder. Turn on **Recursive** to include subfolders. **Return All** reads all pages (up to 10000 entries).
- **Get Metadata**: returns metadata for a file or folder path or ID.
- **Download**: downloads file content to `binary.<property>` of the output (`data` by default). The Dropbox file metadata is included in the output.
- **Upload**: uploads to the given path. If **Text Content** is set, that text is uploaded; otherwise the node reads binary data from `binary.<property>` of the input (`data` by default). **Mode** controls whether to add or overwrite. Uploads use the Dropbox content upload API and are intended for files up to 150 MB.
- **Delete**: deletes a file or folder and returns the deleted metadata.
- **Copy / Move**: copy or move from **From Path** to **To Path**. Turn on **Autorename** to rename on conflict.
- **Search**: searches by query, optionally within a path. **Return All** reads all pages (up to 10000 matches).
- **Folder Create**: creates a folder at the given path.

Dropbox rate limits (429) are retried using `Retry-After` or the error `retry_after` value.

## Credential

- **Dropbox OAuth2** (`dropbox.oauth2`): `clientId` (App key) and `clientSecret` (App secret) from a Dropbox app. Scopes: `files.metadata.read files.content.read files.content.write`. zerodot requests offline access (`token_access_type=offline`) so it can refresh the token. The client secret and tokens are secret.

## License

AGPL-3.0-only
