# @zerodot/karakeep

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/karakeep/karakeep.svg" alt="Karakeep logo" width="48" height="48">

Create, get, list, search, and delete bookmarks in Karakeep. Create, list, and manage lists and their bookmarks. List tags and attach or detach them from bookmarks. The node calls the Karakeep API with an API key.

## Install

In zerodot, go to **System > Nodes** and install **Karakeep**.

Manual: install `@zerodot/karakeep` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### Karakeep (`karakeep.api`)

- **Bookmark**: list, search, get, create, delete
- **List**: list, create, get bookmarks, add bookmark, remove bookmark
- **Tag**: list, attach to bookmark, detach from bookmark

**Bookmark List.** Reads `GET /bookmarks`. **Archived** and **Favourited** filter the results. They are sent only when you set them. **Sort Order** (`desc` by default) is always sent. **Include Content** adds the content of each bookmark when it is on.

**Bookmark Search.** Reads `GET /bookmarks/search` with **Query**. **Search Mode** is `hybrid` by default. The other modes are `fts` (Full Text) and `semantic`. **Query** is sent to Karakeep as text, for example `machine learning`. The node does not add any search syntax. **Sort Order** (`desc` by default) is always sent. **Include Content** is sent only when it is on.

**Bookmark Get.** Reads `GET /bookmarks/<Bookmark ID>`. **Include Content** is sent only when it is on.

**Bookmark Create.** Sends a `POST` to `/bookmarks`.

- **Bookmark Type** `link` (default): sends **URL**.
- **Bookmark Type** `text`: sends **Text**. **Source URL** is sent only for text bookmarks.
- **Title** and **Note** are sent when you set them, for both types.

**Bookmark Delete.** Sends a `DELETE` to `/bookmarks/<Bookmark ID>`. It deletes the bookmark. The node does not ask for confirmation.

**List List.** Reads `GET /lists`.

**List Create.** Sends a `POST` to `/lists`. Set **Name** and **Icon**. **Description** is optional. **List Type** is `manual` (default) or `smart`. For a smart list, set **Query**. **Query** is sent for any list type when it is set.

**List Get Bookmarks.** Reads `GET /lists/<List ID>/bookmarks`. It supports **Limit**, **Cursor**, and **Return All**, as the bookmark list does.

**List Add Bookmark.** Sends a `PUT` to `/lists/<List ID>/bookmarks/<Bookmark ID>`.

**List Remove Bookmark.** Sends a `DELETE` to `/lists/<List ID>/bookmarks/<Bookmark ID>`. It removes the bookmark from the list. It does not delete the bookmark.

**Tag List.** Reads `GET /tags`. Set **Name Contains**, **Sort**, and **Attached By** to filter the tags. Set **Limit**, **Cursor**, and **Return All** to page the results.

**Tag Attach and Detach.** Attach sends a `POST` to `/bookmarks/<Bookmark ID>/tags`. Detach sends a `DELETE` to the same path. Both send a list of tags in the body. Set **Tags** to one or more tags:

- Put one tag per line, or separate them with commas. Example: `news, id:t1`.
- A tag with the prefix `id:` is sent by ID, for example `id:t1`. The prefix is not case sensitive.
- Any other tag is sent by name, for example `news`.
- A tag name cannot contain a comma, because a comma splits the tags.

**Unused field.** The form shows **Tag ID** for every operation. The node does not use it. To pick a tag by ID, use **Tags** with the `id:` prefix.

**Required fields and formats.**

- Bookmark **Get** and **Delete** need **Bookmark ID**.
- Bookmark **Search** needs **Query**.
- Bookmark **Create** needs **URL** for a link bookmark, or **Text** for a text bookmark.
- List **Create** needs **Name** and **Icon**. A smart list also needs **Query**.
- List **Get Bookmarks** needs **List ID**. Add and remove need **List ID** and **Bookmark ID**.
- Tag **Attach** and **Detach** need **Bookmark ID** and at least one tag in **Tags**.
- IDs go into the URL path as one encoded segment.

**Pagination.**

- Bookmark List, Bookmark Search, List Get Bookmarks, and Tag List use cursor pagination.
- **Limit** (1 to 100) is sent to Karakeep as the `limit` parameter.
- With **Return All** on, the node reads every page until Karakeep sends no cursor.
- With **Return All** off and a **Limit**, the node reads pages until it has that number of items. Each request asks only for the items that are still necessary. Pass `nextCursor` as **Cursor** in the next run to get the next items.
- With **Return All** off and **Limit** empty, the node reads every page.

**Output shape.**

- Bookmark List, Bookmark Search, and List Get Bookmarks return `{ "bookmarks": [...], "nextCursor": ... }`. `nextCursor` is `null` when there are no more pages.
- Tag List returns `{ "tags": [...], "nextCursor": ... }`.
- All other operations return the JSON object from Karakeep. When the answer has no body, the node returns `{ "success": true }`.

**Binary data.** The node does not read or write binary data.

**Destructive operations.** **Bookmark Delete** deletes a bookmark. **List Remove Bookmark** and **Tag Detach** remove a link to a bookmark or a list. The node does not ask for confirmation.

**Timeout.** Every request has a timeout. **Timeout** (`timeoutMs`) is 30,000 ms by default. It can be set from 1 to 300,000 ms. A request that takes longer fails. The timeout applies to each request in a run.

**Retries and redirects.** The node does not retry a failed request. It does not follow redirects. A redirect is an error.

**API limits.** Karakeep can answer with 429 when it limits requests. The node reports this with a hint and does not retry.

**Errors.** An error includes the status code and the message from Karakeep. For 401, 403, 404, 409, 422, and 429 the node adds a short hint. Error messages never include the API key.

## Credentials

- **Karakeep API** (`karakeep.api`):
  - **Base URL** (`baseUrl`): the API base URL, including the path `/api/v1`. For example `https://karakeep.example.com/api/v1`. The node does not add the path. A trailing slash is removed. Not secret.
  - **API Key** (`apiKey`): a Karakeep API key. The key is secret.

The node sends the key as a Bearer token. The credential test calls `GET /users/me`, with a timeout of 10 seconds.

Setup steps:

1. Sign in to Karakeep.
2. Create an API key in the Karakeep settings.
3. Copy the key. Keep it secret.
4. In zerodot, create a **Karakeep API** credential. Enter the **Base URL**, for example `https://karakeep.example.com/api/v1`, and the **API Key**.
5. Save the credential and run the test.

## License

AGPL-3.0-only
