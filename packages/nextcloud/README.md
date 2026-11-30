# @zerodot/nextcloud

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/nextcloud/nextcloud.svg" alt="Nextcloud logo" width="48" height="48">

Manage files, folders, shares, trashbin items, users, and groups in Nextcloud (self-hosted or managed) via WebDAV and OCS APIs, and start workflows when files change.

## Install

In zerodot, go to **System > Nodes** and install **Nextcloud**.

Manual: install `@zerodot/nextcloud` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### Nextcloud (`nextcloud.api`)

- **File**: list (`PROPFIND`), search (`SEARCH`), get metadata, download as binary data, upload binary data, create from text, copy, move, delete, set favorite (`PROPPATCH`)
- **Folder**: create (`MKCOL`, with automatic parent folder creation), list, get metadata, copy, move, delete
- **Share**: create, get, get many, update, and delete shares via the OCS Share API (`/ocs/v2.php/apps/files_sharing/api/v1/shares`)
- **Trashbin**: list trashed items, restore to original path, permanently delete an item, empty trashbin
- **User**: get current user, get many, get, create, update, enable, disable, delete, get groups, add to group, remove from group via the OCS Provisioning API
- **Group**: get many, get members, create, delete via the OCS Provisioning API

### On Nextcloud file change (`trigger.nextcloud`)

Polls a Nextcloud folder via WebDAV `PROPFIND` and emits items when:

- **File Created**: a new file or folder appears
- **File Created or Changed**: a file or folder is created or its ETag / modified time changes

## Credentials

Works with both **self-hosted** and **managed** Nextcloud instances:

- **Nextcloud API (`nextcloud.api`)**: `serverUrl` (for example `https://cloud.example.com`), `username`, and an **App Password** created under **Settings > Security > Devices & sessions**.
- **Nextcloud OAuth2 (`nextcloud.oauth2`)**: `serverUrl`, `clientId`, and `clientSecret` registered under **Administration settings > Security > OAuth 2.0 clients**.

Both credential types test the connection against `/ocs/v1.php/cloud/user`.

## License

AGPL-3.0-only
