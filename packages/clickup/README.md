# @zerodot/clickup

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/clickup/clickup.svg" alt="ClickUp logo" width="48" height="48">

Create and manage tasks, lists, folders, and spaces in ClickUp. The node calls the ClickUp API v2. It creates, gets, lists, updates, and deletes tasks. It also gets lists, spaces, and folders. Connect with a personal API token or an OAuth access token.

## Install

In zerodot, go to **System > Nodes** and install **ClickUp**.

Manual: install `@zerodot/clickup` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### ClickUp (`clickup.api`)

- **Task**: create, get, get many, update, delete
- **List**: get, get all
- **Space**: get all
- **Folder**: get all

The node has no trigger.

**Create a task.** Set **List ID** (`listId`) and **Name** (`name`). Both are required. You can also set **Description** (plain text), **Markdown Content**, **Status** (a status name, for example `to do`), and **Priority**. Priority is a number from 1 to 4: 1 urgent, 2 high, 3 normal, 4 low. Fields that are empty are not sent.

**Get a task.** Set **Task ID** (`taskId`). It is required. List ID is not used for this operation.

**Get many tasks.** Set **List ID**. It is required. The node gets one page of tasks from the list. ClickUp returns 100 tasks per page.

- **Archived** (`archived`): include archived tasks. It is off by default.
- **Page** (`page`): the page number, starting at 0. Use it to get the next page.
- **Limit** (`limit`): keep only the first N tasks of the page, from 1 to 100. ClickUp has no limit parameter, so the node does not send it. It cuts the page after the answer arrives.

**Update a task.** Set **Task ID**. Then set the fields to change: **Name**, **Description**, **Markdown Content**, **Status**, or **Priority**. Fields that are empty are not sent.

**Delete a task.** Set **Task ID**. The task is deleted. The node does not ask for a confirmation.

**Get a list.** Set **List ID**. It is required.

**Get all lists.** Set **Folder ID** (`folderId`) to get the lists of that folder. Then Space ID is not needed. If **Folder ID** is empty, set **Space ID** (`spaceId`). The node then gets the lists of the space.

**Get all spaces.** Set **Workspace ID** (`teamId`), the ClickUp team ID. It is required.

**Get all folders.** Set **Space ID**. It is required.

**Output.** The output is the JSON answer of ClickUp. A task is one object. A list of tasks, lists, spaces, or folders is an object with an array in it, for example `tasks`, `lists`, `spaces`, or `folders`. If ClickUp returns no body, for example after a delete, the output is `{ "success": true }`. The node does not use binary data.

**Pagination.** The node does not page by itself. **Get many tasks** returns one page. Change **Page** to get the next page. Each page has up to 100 tasks.

**Requests and limits.** Each request sends the token in the `Authorization` header. A redirect is an error. **Timeout** (`timeoutMs`) is the limit for each request. The default is 30000 ms. The range is 1 to 300000 ms. The node does not retry. For status 429 the error says that the rate limit was reached.

**Errors.** An error names the call and the HTTP status. It adds the message of ClickUp, when ClickUp sends one. For 401, 403, 404, and 429 it adds a short hint. The error never includes the API token.

## Credentials

### ClickUp API token (`clickup.apiToken`)

- **API Token** (`apiToken`), required, secret. A personal API token or an OAuth access token from ClickUp.

Testing the credential calls the current user endpoint of ClickUp.

Setup:

1. In ClickUp, create a personal API token. Or get an OAuth access token for your app.
2. Copy the token.
3. In zerodot, create a **ClickUp API token** credential. Paste the token into **API Token**.
4. Test the credential.

## License

AGPL-3.0-only
