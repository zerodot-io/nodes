# @zerodot/plane

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/plane/plane.svg" alt="Plane logo" width="48" height="48">

Create and manage projects and work items in Plane. List and get projects, and create, get, and list issues. Connect with a Plane API key. Works with Plane Cloud and self-hosted Plane.

## Install

In zerodot, go to **System > Nodes** and install **Plane**.

Manual: install `@zerodot/plane` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### Plane (`plane.api`)

- **Project**: list, get
- **Issue**: create, get, list

The node uses the Plane API v2 (`/api/v2`). Issues are the work items of Plane. The node has no update or delete operation.

Every operation needs **Workspace Slug**. The slug is the part of your Plane URL after the host, for example `my-team` in `https://app.plane.so/my-team/`.

**List projects.** Set **Workspace Slug**. **Per Page** sets the number of results per page, up to 200.

**Get a project.** Set **Workspace Slug** and **Project ID**.

**Create an issue.** Set **Workspace Slug**, **Project ID**, and **Name**. **Description (HTML)** takes HTML text. **Priority** is one of `urgent`, `high`, `medium`, `low`, or `none`. **State ID** is the UUID of the workflow state. Empty values are left out of the request.

**Get an issue.** Set **Workspace Slug**, **Project ID**, and **Issue ID**. The Issue ID is the work item UUID or an identifier such as `PROJ-123`, as the field description says.

**List issues.** Set **Workspace Slug** and **Project ID**. **Per Page** works as in the project list.

**IDs.** IDs and the slug are put in the request path and are encoded. A slash in a value does not change the path.

**Output.** The node returns the JSON answer of Plane on the `out` port. A list operation returns the answer of Plane as it is, so the list of items is in the field that Plane uses for it. If the answer has no body, the output is `{ "success": true }`.

**Pagination.** The node sends one request. It sets `per_page` from **Per Page**. It does not send a cursor or follow pages. Plane's answer decides how many items come back.

**Errors.** A failed call stops the run with the status and the message of Plane. For 401, 403, 404, and 429 the message also says what to check. The API key is never part of an error message.

**Timeout.** The `timeoutMs` field sets the time limit of one call in milliseconds. The default is 30000. The maximum is 300000.

## Credentials

- **Plane API key** (`plane.apiKey`): two fields.
  - **API Key** (`apiKey`, secret): a personal access token from Plane Profile Settings. Required.
  - **Base URL** (`baseUrl`): the address of your Plane instance. The default is `https://api.plane.so`, which is Plane Cloud. Change it only for a self-hosted instance. It must start with `http://` or `https://`. A trailing slash is removed.

zerodot tests the credential by reading the current user of Plane.

Setup:

1. In Plane, open **Profile Settings > Personal Access Tokens** and create a token.
2. Copy the token.
3. In zerodot, create a **Plane API key** credential. Paste the token into **API Key**.
4. For a self-hosted instance, set **Base URL** to the address of your instance. Leave it empty for Plane Cloud.

## License

AGPL-3.0-only
