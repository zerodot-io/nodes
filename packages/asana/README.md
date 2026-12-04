# @zerodot/asana

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/asana/asana.svg" alt="Asana logo" width="48" height="48">

Create, get, and update tasks and projects in Asana. List tasks, projects, workspaces, and users. Connect with a personal access token, or with OAuth2 and your Asana account.

## Install

In zerodot, go to **System > Nodes** and install **Asana**.

Manual: install `@zerodot/asana` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### Asana (`asana.api`)

- **Task**: create, get, update, get many
- **Project**: create, get, update, get many
- **Workspace**: get many
- **User**: get, get many

**Authentication.** Choose **Personal Access Token** or **OAuth2**. The node shows the credential type that matches your choice.

**IDs.** Asana IDs are GIDs. Use the GID of a task, project, workspace, or user. For **Assignee** and **User ID**, you can also use `me`.

**Task create.** Needs **Workspace** and **Name**. Other fields are optional:

- **Notes**: plain text.
- **Assignee**: a user GID, or `me`.
- **Project IDs**: project GIDs with commas between them.
- **Due On**: a date as `YYYY-MM-DD`.
- **Due At**: a date and time as an ISO 8601 timestamp.
- **Completed**: true or false.

The node sends the dates as text. Asana checks them.

**Task get and update.** Need **Task ID**. **Update** sends only the fields you fill in. It accepts **Name**, **Notes**, **Assignee**, **Project IDs**, **Due On**, **Due At**, and **Completed**.

**Task get many.** Needs either **Project ID**, or both **Assignee** and **Workspace**. If **Project ID** is set, the node lists the tasks of that project and ignores **Assignee**. Otherwise it lists the tasks of the assignee in the workspace.

**Project create.** Needs **Workspace** and **Name**. Other fields are optional:

- **Notes**, **Color** (for example `dark-green`), **Archived**.
- **Due On** and **Start On**, as `YYYY-MM-DD`.
- **Privacy Setting**, for example `public_to_workspace` or `private_to_team`.

**Project get and update.** Need **Project ID**. **Update** sends only the fields you fill in.

**Project get many.** Needs **Workspace**. **Archived** is optional. When it is set, the node sends it as a filter.

**User get.** Needs **User ID**. **User get many** takes an optional **Workspace**. When it is set, the users are limited to that workspace.

**Workspace get many.** Takes no input.

**Opt Fields.** Comma-separated field names, for example `gid,name,notes`. The node sends them as `opt_fields` with each request.

**Get many.** Without **Return All**, the node returns one page. **Limit** sets the number of items. It defaults to 50, and the maximum is 100. With **Return All**, the node follows the next page offset until there are no more items. It stops at 5000 items. Each page has up to 100 items.

**Output.** Get, create, and update return the `data` object of the Asana answer. Get many returns an array of the items.

**Destructive operations.** The node has no delete operation. Update can change or complete a task, and it can archive a project.

**Binary data.** The node does not read or write binary data.

**Limits and retries.** Each call has a timeout. The default is 30 seconds. When Asana returns HTTP `429`, the node waits for the `Retry-After` time, or for 1, 2, and 3 seconds when the header is missing. It retries up to 3 times. The node does not follow redirects.

Error messages include the Asana messages. Hints are added for these statuses:

- `401`: the token was not accepted.
- `403`: the token may lack access to the resource.
- `404`: check the IDs.
- `429`: the rate limit was reached.

## Credentials

### Asana Personal Access Token (`asana.pat`)

- `apiToken`: the personal access token. This value is secret.

Setup:

1. In Asana, open **My Settings > Apps > Developer apps**.
2. Create a personal access token and copy it.
3. In zerodot, create an **Asana Personal Access Token** credential.
4. Paste the token into the `apiToken` field. Save and test the credential.

### Asana OAuth2 (`asana.oauth2`)

- `clientId`: the client ID of your Asana OAuth app. This value is not secret.
- `clientSecret`: the client secret of your Asana OAuth app. This value is secret.
- `scope`: optional. Separate scopes with commas or spaces. If it is empty, the node uses these scopes: `tasks:read`, `tasks:write`, `projects:read`, `projects:write`, `workspaces:read`, and `users:read`.
- `accessToken`, `refreshToken`, `expiresAt`, `tokenType`, and `grantedScope`: written by zerodot after you connect the account. Do not set them yourself. `accessToken` and `refreshToken` are secret.

The node uses the Asana authorization URL `https://app.asana.com/-/oauth_authorize` and the token URL `https://app.asana.com/-/oauth_token`. It uses PKCE, and it sends the client credentials in the request body.

Setup:

1. Create an OAuth app for Asana, and copy its client ID and client secret.
2. In zerodot, create an **Asana OAuth2** credential.
3. Paste the client ID into `clientId` and the client secret into `clientSecret`.
4. Set `scope` if you need other scopes than the defaults.
5. Connect the account and sign in with Asana. Save and test the credential.

Both credential types test the credential with `GET /users/me?opt_fields=gid,name`.

## License

AGPL-3.0-only
