# @zerodot/onedrive

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/onedrive/onedrive.svg" alt="OneDrive logo" width="48" height="48">

Manage files and folders in OneDrive through Microsoft Graph. List, get, download, upload, copy, move, search, and delete files. Create, list, and delete folders. Downloads and uploads use binary data. The node has no trigger.

## Install

In zerodot, go to **System > Nodes** and install **OneDrive**.

Manual: install `@zerodot/onedrive` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### OneDrive (`onedrive.api`)

- **File**: list, get, download, upload, delete, copy, move, search
- **Folder**: create, list, delete

**Item and parent IDs.** Use an item ID from a previous run. In **Parent ID**, `root` means the top-level folder of the drive. **Item ID** is needed for get, download, delete, copy, and move, and for deleting a folder. For get and download, you can use **Path** instead. A path is from the drive root, for example `/Documents/report.pdf`. The node uses the path when the item ID is empty.

**Parent ID.** Used by file list and upload, and by folder create and list. The default is `root`. File list and folder list both give all children of the folder, files and folders.

**Copy and move.** Set **Destination Parent ID** to the ID of the target folder. **Name** is optional. When it is empty, the item keeps its current name. Copy sends a request to Microsoft Graph. Graph may finish the copy later. The output shows the status and the monitor URL.

**Upload.** Set **Name** and the parent. The node reads the file from the binary property named in **Binary Property** (`data` by default). If that property is not in the input, the node uses **Text Content** as UTF-8 text. The node sends the whole file in one request. Microsoft Graph takes at most 250 MB in one upload. A larger file fails before any call, with a clear error. The node does not create upload sessions.

**Download.** The node gets the item, then the file bytes. The output is the item with the file in `binary` under the name of **Binary Property**. The file name is the item name. The MIME type comes from the item. A folder cannot be downloaded. Microsoft Graph may answer with a redirect to the file. The node follows it without the access token.

**List, search, and return all.** List and search follow Graph pages. Each request asks for up to 200 items. With **Return All** off, the node stops at **Limit** (1 to 200, 50 by default). With **Return All** on, the node reads up to 10,000 items.

**Search.** **Query** is the search text for OneDrive. The node searches the whole drive from the root. Single quotes in the text are doubled, so `it's` becomes `'it''s'`.

**Create folder.** **Conflict Behavior** sets what happens when a folder with the same name exists: **Rename** (default), **Fail**, or **Replace**.

**Output.**
- List, search, and folder list return an array of items.
- Get, upload, move, and folder create return the item.
- Each item has these fields: `id`, `name`, `size`, `file`, `folder`, `parentReference`, `webUrl`, `createdDateTime`, `lastModifiedDateTime`, and `@microsoft.graph.downloadUrl`.
- Copy returns `success`, `id`, `status`, `monitorUrl`, and `async`. `async` is true when Graph returns status 202.
- Delete returns `success`, `id`, and `deleted`.

**Destructive operations.** Upload to a name that exists replaces the content of that file. Delete removes the file or folder with the given ID. Move changes where an item is stored. The node does not ask for a confirmation.

**Links.** The node follows `@odata.nextLink` only when it is a Microsoft Graph address. A link to another host is refused before any call, so the access token is never sent there.

**Limits and retries.** The node calls Microsoft Graph v1.0. Each call has a timeout (**timeoutMs**, 30000 by default, up to 300000). When Graph answers 429 or 503 with a `Retry-After` of 30 seconds or less, the node waits and tries again, up to 3 times. Other errors stop the run. The error text includes the Graph error code and message. For 401, 403, 404, 429, and 503, it also gives a short hint.

## Credentials

- **OneDrive OAuth2** (`onedrive.oauth2`).
  - **Tenant** (`tenant`): the Microsoft tenant ID or domain. The default is `common`. Sign-in and token refresh use this tenant.
  - **Client ID** (`clientId`): the application (client) ID of your app. Not secret.
  - **Client Secret** (`clientSecret`): the client secret value of your app. Secret.
  - **Access token**, **refresh token**, **expires at**, **token type**, and **granted scope**: set by zerodot after you sign in. You do not enter them. The access token and the refresh token are secret.

  The node asks Microsoft for these scopes: `offline_access` and `Files.ReadWrite`. The sign-in uses PKCE and asks for consent.

  Setup:
  1. In the Microsoft Entra admin center, register an app. For **Tenant** `common`, allow more than your own tenant in the supported account types.
  2. Under API permissions, add the Microsoft Graph delegated permissions `Files.ReadWrite` and `offline_access`.
  3. Under Certificates & secrets, create a client secret. Copy its value.
  4. Copy the application (client) ID from the app overview.
  5. In zerodot, open the OneDrive OAuth2 credential. Enter the client ID and the client secret. Keep **Tenant** as `common` for personal accounts and multi-tenant apps, or enter your tenant ID or domain for a single work or school tenant.
  6. Sign in with the Microsoft account that owns the files.

## License

AGPL-3.0-only
