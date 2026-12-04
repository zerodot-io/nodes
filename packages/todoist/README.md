# @zerodot/todoist

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/todoist/todoist.svg" alt="Todoist logo" width="48" height="48">

Create and manage tasks, projects, sections, labels, and comments in Todoist. Get, create, update, close, reopen, move, and delete items. The node calls the Todoist API v1 with an API token.

## Install

In zerodot, go to **System > Nodes** and install **Todoist**.

Manual: install `@zerodot/todoist` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### Todoist (`todoist.api`)

- **Task**: Get Many, Get, Create, Update, Close, Reopen, Move, Delete
- **Project**: Get Many, Get, Create, Update, Delete
- **Section**: Get Many, Get, Create, Update, Delete
- **Label**: Get Many, Get, Create, Update, Delete
- **Comment**: Get Many, Get, Create, Update, Delete

### Behavior notes

- **API.** The node uses the Todoist API v1 under `https://api.todoist.com/api/v1`.
- **IDs.** IDs are text. Get, update, delete, close, reopen, and move need the ID of the item: **Task ID**, **Project ID**, **Section ID**, **Label ID**, or **Comment ID**. The node encodes an ID in the URL path, so a slash in an ID cannot change the path.
- **Task Create.** **Content** is required. The other fields are optional:
  - **Description**, **Project ID**, **Section ID**, **Parent ID**, and **Assignee ID**
  - **Labels**: label names
  - **Priority**: 1 is P4 (normal), 2 is P3 (medium), 3 is P2 (high), and 4 is P1 (urgent)
  - **Due String**: for example `tomorrow at 12`
  - **Due Date**: `YYYY-MM-DD`. **Due Datetime**: RFC3339. **Due Language**: for example `en`
  - **Duration** and **Duration Unit** (`minute` or `day`)
  - **Deadline Date**: `YYYY-MM-DD`
- **Task Update.** The node sends only the fields that you fill in. **Labels** replace the full label list of the task. To move a task, use **Move**. Update cannot change the project, section, or parent.
- **Task Move.** Set exactly one of **Project ID**, **Section ID**, or **Parent ID**. Otherwise the node fails before it calls Todoist.
- **Task Get Many.** The filters are **Project ID**, **Section ID**, **Parent ID**, **Label Filter** (a label name), and **IDs** (a list of task IDs). There is no filter text. Each filter is sent as its own value.
- **Project Create.** **Name** is required. Other fields: **Description**, **Color** (a color name), **Favorite**, and **View Style** (`list`, `board`, or `calendar`).
- **Section Create.** **Name** and **Project ID** are required. Other fields: **Order** and **Description**.
- **Section Get Many.** The filter is **Project ID**.
- **Section Update.** Fields: **Name**, **Section Order**, **Collapsed**, and **Description**. **Order** is sent as the section order when **Section Order** is empty. If both are set, **Section Order** wins.
- **Label Create.** **Name** is required. Other fields: **Color**, **Order**, and **Favorite**.
- **Comment Get Many and Create.** Set exactly one of **Task ID** or **Project ID**. Otherwise the node fails. **Create** also needs **Content**.
- **Comment Update.** Needs **Comment ID** and **Content**.
- **Limits.** **Limit** is from 1 to 200 for the Get Many operations. A run makes one call, so the node returns one page. A list answer has `results` and `next_cursor`. To get the next page, set **Cursor** to `next_cursor` from the previous answer.
- **Output.** The node returns the JSON answer of Todoist. When Todoist sends no content, the output is `{ "success": true }`. This happens for Close, Reopen, and Delete.
- **Errors.** When Todoist returns an error status, the node fails. The message has the error text from Todoist and a hint. The API token is never in the message.
- **Destructive operations.** **Delete** removes a task, project, section, label, or comment. **Close** completes a task.
- **Binary data.** None.
- **Timeout.** The **Timeout** setting is in milliseconds. It is 30000 by default and up to 300000.
- **Retries.** None.

## Credentials

### Todoist API Token (`todoist.apiToken`)

- **API Token** (`apiToken`): the API token from Todoist. This value is secret. Find it in Todoist under **Settings > Integrations > Developer**.

The token is sent as a Bearer token in the `Authorization` header of each request. The package does not set token scopes.

The credential is tested with `GET /api/v1/projects?limit=1`.

Setup:

1. In Todoist, go to **Settings > Integrations > Developer**.
2. Copy your API token.
3. In zerodot, create a **Todoist API Token** credential and paste the token.

## License

AGPL-3.0-only
