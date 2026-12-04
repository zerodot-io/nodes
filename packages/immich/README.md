# @zerodot/immich

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/immich/immich.svg" alt="Immich logo" width="48" height="48">

Get and search assets, list and get albums, and get the current user in Immich. The node calls the Immich API with an API key.

## Install

In zerodot, go to **System > Nodes** and install **Immich**.

Manual: install `@zerodot/immich` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### Immich (`immich.api`)

- **Asset**: get, get all, search
- **Album**: get all, get
- **User**: get current user

**Get (asset).** Set **Asset ID**. The node reads `/api/assets/<asset ID>` and returns the asset.

**Get All (asset).** Returns one page of assets, with **Size** and **Page**. The node sends a `POST` to `/api/search/metadata`. The node does not read the next page. Use a new run with a higher **Page** to read more.

**Search (asset).** Set **Query** to the text to search for. The node sends a `POST` to `/api/search/smart` with the query, **Size**, and **Page**. It returns one page.

**Get All (album).** Returns all albums from `GET /api/albums`. The node does not page.

**Get (album).** Set **Album ID**. The node reads `/api/albums/<album ID>`.

**Get Current User.** Reads `/api/users/me`.

**Required fields and formats.**

- **Get (asset)** needs **Asset ID**.
- **Search** needs **Query**.
- **Get (album)** needs **Album ID**.
- **Size** is a whole number from 1 to 100. The default is 25.
- **Page** is a whole number, 1 or more. The default is 1.
- The node encodes IDs in the URL path. A value with a `/` stays one path segment.

**Output shape.**

- **Get** returns the JSON object from Immich.
- **Get All (asset)** and **Search** return the JSON object from Immich as it is. The result of a metadata search and a smart search is an object with the matching assets in it.
- **Get All (album)** returns `{ "value": [...] }`. Immich sends a list, and the node puts it under `value`.
- **Get (album)** and **Get Current User** return the JSON object from Immich.
- When Immich sends an empty answer, the node returns `{ "success": true }`.
- When Immich sends a success status with an answer that is not JSON, the node fails. The message gives the method, the path, and the status.

**Binary data.** The node does not download or upload files. It returns metadata only.

**Destructive operations.** None. All operations read data.

**Timeout.** Every request has a timeout. **Timeout** (`timeoutMs`) is 30,000 ms by default. It can be set from 1 to 300,000 ms. A request that takes longer fails.

**Retries and redirects.** The node does not retry a failed request. It does not follow redirects. A redirect is an error.

**API limits.** Immich can answer with 429 when it limits requests. The node reports this with a hint, and does not retry.

**Errors.** An error includes the status code and the message from Immich. For 401, 403, 404, and 429 the node adds a short hint. Error messages never include the API key.

## Credentials

- **Immich API key** (`immich.credential`):
  - **Instance URL** (`baseUrl`): the URL of your Immich server, for example `https://photos.example.com`. A path in the URL is kept, so `https://host.example.com/immich` calls `https://host.example.com/immich/api/...`. A final `/api` part is removed. Not secret.
  - **API Key** (`apiKey`): the API key of your Immich account. The key is secret.

The credential test calls `GET /api/users/me` with the key, with a timeout of 10 seconds. The key is sent in the `x-api-key` header.

Setup steps:

1. Sign in to your Immich web app.
2. Open **Account Settings > API Keys** and create a new key.
3. Copy the key. Keep it secret.
4. In zerodot, create an **Immich API key** credential. Enter the **Instance URL** and the **API Key**.
5. Save the credential and run the test.

If an action fails with 403, the key may lack the permission it needs.

## License

AGPL-3.0-only
