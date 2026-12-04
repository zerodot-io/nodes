# @zerodot/baserow

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/baserow/baserow.svg" alt="Baserow logo" width="48" height="48">

Read and write rows in Baserow tables. List, get, create, update, and delete rows. List the tables of the database and the fields of a table. Connect with a database token and the URL of your Baserow server, Baserow Cloud or self-hosted.

## Install

In zerodot, go to **System > Nodes** and install **Baserow**.

Manual: install `@zerodot/baserow` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### Baserow (`baserow.api`)

- **Row**: list, get, create, update, delete
- **Table**: list
- **Field**: list

The node lists tables and fields. It cannot create, change, or delete them.

**Table ID and Row ID.** Row operations need **Table ID**, a positive whole number. **Get**, **Update**, and **Delete** also need **Row ID**, a positive whole number. **Field** list needs **Table ID**. **Table** list needs no input.

**Data.** **Create** and **Update** need **Data**, an object of field values. Keys are `field_<id>`, for example `{ "field_1": "Ada" }`. When **User Field Names** is on, the keys are field names.

**User Field Names.** When on, the node sends and reads human-readable field names. When off, the keys are `field_<id>`.

**List rows.** These settings change the result:

- **Page**: the page to read, starting at 1.
- **Size**: rows per page, up to 200. The Baserow default applies when it is empty. With **Return All**, an empty **Size** asks for 200 rows per page.
- **Search**: a text to search for in the rows.
- **Order By**: a field with `+` for ascending or `-` for descending order. For example, `-field_1`.
- **Filter Type**: sent as `filter_type`, for example `AND` or `OR`. The node does not send filter conditions.
- **View ID**: limit the rows to a view.

Without **Return All**, the node reads one page. The output is the Baserow answer with `count`, `next`, `previous`, and `results`.

With **Return All**, the node reads the pages in order, starting at **Page**, until `next` is empty or until **Limit** rows are read. **Limit** has no default and no maximum. When it is empty, the node reads all rows. If **Size** is empty, the node asks for 200 rows per page in this mode. The output has `count`, `next` (always empty), `previous` (always empty), and `results`.

**Output.** Get, create, and update return the row. Delete returns `{ "success": true }` when Baserow answers with `204 No Content`. Table and field list return what Baserow sends.

**Destructive operations.** **Delete** removes a row. The node does not ask for a confirmation.

**Send Webhook Events.** When set, Baserow sends webhook events for the change. This applies to create, update, and delete. When not set, the node does not send the option.

**Binary data.** The node does not read or write binary data.

**Limits and retries.** Each call has a timeout. The default is 30 seconds. The timeout applies to each try. The node retries `GET` requests only. It tries them up to 3 times in total when Baserow answers `429` or `503`. It waits 0.5 seconds before the second try and 1 second before the third. Other methods are not retried. The node does not follow redirects.

Error messages include the Baserow message. Hints are added for these statuses:

- `400`: check the parameters.
- `401`: the database token was not accepted.
- `403`: check the permissions of the database token.
- `404`: check the IDs and the URL.
- `413`: the request was too large.
- `429`: the rate limit was reached.
- `503`: Baserow is not available.

## Credentials

### Baserow Database Token (`baserow.databaseToken`)

- **Base URL** (`baseUrl`): the URL of the Baserow API. The default is `https://api.baserow.io`. Use your own server URL if you run a self-hosted Baserow. The URL must start with `http://` or `https://`. A path is kept, so a server under a sub-path such as `https://example.com/baserow` works. Enter only the server address. A trailing `/api`, a query, and a hash are removed. This value is not secret.
- **Token** (`token`): the database token. This value is secret.

The node sends the token in the `Authorization: Token <token>` header. The node does not set scopes. The token needs access to the tables that you use.

The test of the credential lists the tables with `GET /api/database/tables/all-tables/`.

Setup:

1. In Baserow, create a database token and copy it.
2. In zerodot, create a **Baserow Database Token** credential.
3. Enter the URL of your Baserow server in **Base URL**. Use `https://api.baserow.io` for Baserow Cloud.
4. Paste the token into **Token**. Save and test the credential.

## License

AGPL-3.0-only
