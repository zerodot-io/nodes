# @zerodot/sentry

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/sentry/sentry.svg" alt="Sentry logo" width="48" height="48">

Work with issues, projects, and organizations in Sentry. List, get, update, and delete issues, and list and get projects and organizations. Connect with a Sentry auth token. Works with sentry.io and with a self-hosted Sentry.

## Install

In zerodot, go to **System > Nodes** and install **Sentry**.

Manual: install `@zerodot/sentry` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### Sentry (`sentry.api`)

The node uses the Sentry Web API under `/api/0` of the **Server** URL.

- **Organization**: list, get
- **Project**: list, get
- **Issue**: list, get, update, delete

**Required fields.**
- Organization get and Project list need **Organization Slug**.
- Project get and Issue list need **Organization Slug** and **Project Slug**.
- Issue get, update, and delete need **Issue ID**.
- Issue update uses **Status** and **Assigned To**. Leave a field empty to keep its current value.

**Query.** Issue list sends **Query** to Sentry as the search query. For example, `is:unresolved`. When it is empty, the node sends no query, and Sentry applies its own default.

**Limit and Return All.** When **Return All** is off, the node returns at most **Limit** items (default 50, from 1 to 5000). When it is on, the node follows the pagination links of Sentry and returns up to 5000 items. Each request asks for up to 100 items.

**Output.** List operations give an array of the items as Sentry returns them. Get and update give one object. Delete gives `{ "success": true }` when Sentry sends no body.

**Update.** Update sends the status and the assignee to Sentry. Use a status such as `resolved`, `unresolved`, or `ignored`. The node does not check the value.

**Delete.** Delete removes the issue in Sentry. The node does not ask for a confirmation.

**Errors and limits.** When Sentry returns an error, the node fails with the status code and the message of Sentry. For 403 and 404 errors, the message also says to check the IDs and the token. A redirect makes the request fail. The node refuses a pagination link to another host. The **Timeout** (`timeoutMs`) of a request is 30000 ms by default, and up to 300000 ms.

**Binary data.** The node does not read or write binary data.

## Credentials

- **Sentry auth token** (`sentry.token`):
  - **Auth Token** (`authToken`): a Sentry auth token. This field is secret.
  - **Server** (`server`): the base URL of Sentry. The default is `https://sentry.io`. Set it to the URL of your self-hosted Sentry.

The token needs the scopes for the operations that you use. The code does not list the scopes.

Setup steps:

1. In Sentry, create an auth token with the scopes that you need.
2. In zerodot, create a **Sentry auth token** credential.
3. Paste the token into **Auth Token**.
4. For a self-hosted Sentry, set **Server** to your base URL. For sentry.io, keep the default.
5. Save the credential. zerodot calls the organizations endpoint to test it.

## License

AGPL-3.0-only
