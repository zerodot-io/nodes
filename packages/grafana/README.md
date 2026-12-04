# @zerodot/grafana

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/grafana/grafana.svg" alt="Grafana logo" width="48" height="48">

Manage dashboards, folders, datasources, and annotations in Grafana. Search, get, create or update, and delete dashboards. List, get, create, update, and delete folders and datasources. List, create, and delete annotations. Connect with a service account token.

## Install

In zerodot, go to **System > Nodes** and install **Grafana**.

Manual: install `@zerodot/grafana` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### Grafana (`grafana.api`)

- **Dashboard**: search, get by UID, create or update, delete
- **Folder**: list, get by UID, create, update, delete
- **Datasource**: list, get by UID, create, update, delete
- **Annotation**: list, create, delete

**UID.** Required for dashboard get and delete, folder get, update, and delete, and datasource get, update, and delete. The value is put in the request path and encoded.

**Dashboard search.** Finds dashboards only. **Query** matches dashboard titles. **Folder UIDs** takes one or more folder UIDs, separated by commas, for example `folder-a,folder-b`. The node sends the text as it is. **Limit** (1 to 5000) and **Page** (1 or more) are optional.

**Dashboard create or update.** **Dashboard** is required. It is a dashboard JSON object. Give it a `uid` to update an existing dashboard. **Overwrite** (off by default) lets the update replace a dashboard with the same UID. **Folder UID** places the dashboard in a folder. **Message** is the commit message for the new version. The node posts the dashboard to Grafana's `/api/dashboards/db` endpoint.

**Dashboard delete.** Deletes the dashboard with the UID. The node does not ask for confirmation.

**Folder.** List takes **Limit** (1 to 5000) and **Page** (1 or more). Create needs **Title** and takes an optional **Folder UID** for the new folder. Update needs **UID** and **Title**, and takes an optional **Version**. The version is sent for optimistic concurrency. Delete removes the folder with the UID.

**Datasource.** Create needs **Datasource**, a datasource JSON object. It is sent as the request body. Update needs **UID** and **Datasource**. Delete removes the datasource with the UID. List and get have no limit or page options.

**Annotation list.** **From** and **To** are times in epoch milliseconds. **Dashboard UID** and **Limit** (1 to 5000) are optional. **Tags** is a comma-separated list. Each tag is sent as its own `tags` value. Empty tags are skipped.

**Annotation create.** **Time** (epoch milliseconds) and **Text** are required. **Dashboard UID**, **Panel ID**, **Time End** (epoch milliseconds), and **Tags** (comma-separated) are optional.

**Annotation delete.** Needs **Annotation ID** (1 or more). Deletes the annotation.

**Changes.** Create, update, and delete operations change Grafana. Delete removes dashboards, folders, datasources, and annotations. The node does not ask for confirmation.

**Pagination.** Dashboard search and folder list use **Page** and **Limit**. The node makes one call and does not follow pages. Annotation list has **Limit** only. Datasource list has no paging options. Each of these also makes one call.

**Output.** The node returns the JSON that Grafana sends. If the answer has no body, the output is `{ "success": true }`. If the answer is text and not JSON, the output is that text.

**Organization.** If **Organization ID** is set in the credential, the node sends it in the `X-Grafana-Org-Id` header.

**Binary data.** Not used.

**Errors.** A Grafana error stops the run and shows the request, the status code, and the message from Grafana. For 401, 403, 404, and 409, the error adds a hint. The token is never in the error text. Redirects are errors.

**Limits.** Each request waits up to `timeoutMs` (30000 milliseconds by default, up to 300000). The node does not retry a request.

## Credentials

- **Grafana API** (`grafana.api`): the Grafana URL and a service account token.
  - **Base URL** (`baseUrl`): the Grafana base URL, for example `https://grafana.example.com`. Trailing slashes are removed. This value is not secret.
  - **API Token** (`apiToken`): a Grafana service account token. It is sent as a bearer token. This value is secret.
  - **Organization ID** (`orgId`): optional. The organization that the requests use. It is sent as `X-Grafana-Org-Id`. This value is not secret.

The credential has the same ID as the node type, `grafana.api`. The node does not check token scopes. The service account must have the permissions for each operation that you run. The credential test calls `GET /api/user`, with a timeout of 10 seconds.

1. In Grafana, create a service account. Give it the permissions for the operations you need.
2. Add a token to the service account and copy it.
3. In zerodot, create a **Grafana API** credential.
4. Enter the base URL and the token. Add the organization ID only if the requests must use a specific organization.
5. Save the credential and run the test.

## License

AGPL-3.0-only
