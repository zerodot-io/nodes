# @zerodot/dropbox

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/dropbox/dropbox.svg" alt="Dropbox logo" width="48" height="48">

Manage files and folders in Dropbox. List, get metadata, download, upload, search, copy, move, and delete files, and create, list, or delete folders.

## Install

In zerodot, go to **System > Nodes** and install **Dropbox**.

Manual: install `@zerodot/dropbox` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### Dropbox (`dropbox.api`)

- **File**: list, get metadata, download, upload, delete, copy, move, search
- **Folder**: create, list, delete

**Paths.** A path like `/Documents/file.txt` works. A path without a leading `/` gets one. An ID like `id:...` works where a path is used. For list and search, an empty path or `/` means the root folder. Get metadata, download, upload, delete, and folder create need a path that is not the root. Copy and move need **From Path** and **To Path**, and neither can be the root.

**List.** Lists the entries in a folder. Turn on **Recursive** to include subfolders. Without **Return All**, the node returns up to **Limit** entries (1 to 2000, default 100). With **Return All**, it returns up to 10,000 entries. The node reads the next pages with a cursor. Each page asks for up to 2000 entries.

**Get Metadata.** Returns the metadata of a file or folder.

**Download.** Downloads a file. The output is the Dropbox file metadata, and the file is in `binary.<Binary Property>` (`data` by default). The file name comes from the metadata, or from the path.

**Upload.** Uploads a file to **Path**. If **Text Content** is set, the text is uploaded as UTF-8. Otherwise the file is read from `binary.<Binary Property>` of the input (`data` by default). The node sends the whole file in one request.
- **Mode** `Add` fails if a file exists at the path. `Overwrite` replaces it.
- **Autorename** renames the file if there is a conflict.
- **Mute** stops Dropbox from notifying users about the change.

The output is the Dropbox file metadata.

**Delete.** Deletes a file or a folder. The output is the metadata of the deleted item.

**Copy and Move.** Copy or move from **From Path** to **To Path**. **Autorename** renames the item if there is a conflict. The output is the metadata of the new item.

**Search.** Searches for **Query** text, which is plain text. Set **Path** to search only in a folder. The search is not limited to file names. Without **Return All**, the node returns up to **Limit** matches (1 to 2000, default 100). With **Return All**, it returns up to 10,000 matches. Each search page asks for up to 1000 matches, and the node reads the next pages with a cursor. The output is an array of the matches. List output is also an array.

**Folder create.** Creates the folder at **Path**. **Autorename** renames the folder if there is a conflict. The output is the folder metadata.

**Folder list and delete.** Work like the file list and delete. Folder delete removes the folder.

**Errors and rate limits.** An error says what Dropbox could not do, the status, and Dropbox's summary. Hints are added for 401, 403, 404, 409, and 429. When Dropbox answers with HTTP 429, the node waits for the `Retry-After` time (1 second if there is none, at most 60 seconds). It tries again up to 3 more times. If the limit is still hit, the node fails with the Dropbox error.

**Timeout.** **Timeout Ms** limits each request. The default is 30000 (30 seconds), and the maximum is 300000.

**Binary data.** Download writes the file to `binary.<Binary Property>` of the output. Upload reads the file from `binary.<Binary Property>` of the input. The binary field name is set by **Binary Property**.

**Triggers.** This package has no trigger.

## Credentials

### Dropbox OAuth2 (`dropbox.oauth2`)

- **App Key** (`clientId`): the app key of a Dropbox app. Not secret.
- **App Secret** (`clientSecret`): the app secret of a Dropbox app. Secret.
- **Access token** (`accessToken`), **refresh token** (`refreshToken`), **expiry** (`expiresAt`), **token type** (`tokenType`), and **granted scope** (`grantedScope`): set by zerodot after sign-in. The access token and the refresh token are secret.

Scopes: `files.metadata.read`, `files.content.read`, `files.content.write`.

The sign-in asks Dropbox for offline access (`token_access_type=offline`), so zerodot can refresh the token. The node checks the credential by calling the current account.

Setup steps:

1. In the Dropbox App Console, create an app.
2. In the app permissions, turn on `files.metadata.read`, `files.content.read`, and `files.content.write`.
3. Copy the App key and the App secret.
4. In zerodot, create a **Dropbox OAuth2** credential. Enter the App key and the App secret.
5. Sign in with Dropbox and allow access.

## License

AGPL-3.0-only
