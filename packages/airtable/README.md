# @zerodot/airtable

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/airtable/airtable.svg" alt="Airtable logo" width="48" height="48">

Read and write records in Airtable tables. List, get, create, update, and delete records in your bases. Connect with a personal access token from Airtable.

## Install

In zerodot, go to **System > Nodes** and install **Airtable**.

Manual: install `@zerodot/airtable` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### Airtable (`airtable.api`)

- **Record**: list, get, create, update, delete

**Base and table.** Every operation needs **Base ID**, for example `appXXXXXXXXXXXXXX`. It also needs **Table ID or Name**, the ID or the name of the table in the base.

**Get, update, and delete.** These need **Record ID**, for example `recXXXXXXXXXXXXXX`.

**Create and update.** These need **Fields**, an object of field values. Keys are field names or field IDs. **Typecast** lets Airtable convert text values to the type of the field. **Return Fields by Field ID** returns the fields with their IDs as keys. **Update** sends a PATCH request with the fields you set.

**List.** These settings change the result:

- **Fields**: only return these fields. Leave empty to return all fields.
- **Filter by Formula**: an Airtable formula. For example, `{Done}=1` returns the records where the field `Done` is 1.
- **View**: the name or ID of a view in the table.
- **Sort**: a JSON array. For example, `[{"field":"Name","direction":"asc"}]`. Each item needs a `field`. `direction` is optional.
- **Max Records**: the most records that Airtable returns in total.
- **Page Size**: records per page, up to 100.
- **Return Fields by Field ID**: see above.

Without **Return All**, the node sends one request and returns one page. The output has `records` and, when more pages exist, an `offset`. The node has no input for an offset, so it cannot read the next page. Use **Return All** to read more records.

With **Return All**, the node follows the `offset` of each page until there are no more records. It stops at **Limit** records. The default is 100, and the maximum is 5000. If **Max Records** is set, the node also stops at that number, and the smaller of the two wins. Each request asks for **Page Size** records, up to 100. The default is 100.

**Output.** List returns `{ "records": [...] }` with Return All, or the Airtable answer for one page without it. Get, create, and update return the record as Airtable sends it, with `id`, `fields`, and `createdTime`. Delete returns the Airtable answer, for example `{ "records": [{ "id": "rec...", "deleted": true }] }`.

**Destructive operations.** **Delete** removes one record. Each run deletes one record ID. The node does not ask for a confirmation.

**Binary data.** The node does not read or write binary data.

**Limits and retries.** Each call has a timeout. The default is 30 seconds. On HTTP `429`, the node waits for the `Retry-After` seconds, or 30 seconds when the header is missing. It retries up to 3 times. It does not retry when the wait is longer than 30 seconds. The node does not follow redirects.

Error messages include the Airtable message and the error type. Hints are added for these statuses:

- `401`: the access token was not accepted.
- `403`: the token may lack access to the base or table.
- `404`: check the base, table, and record IDs.
- `422`: check the fields, formula, view, or record IDs.
- `429`: the rate limit was reached.
- `503`: Airtable is not available.

## Credentials

### Airtable Personal Access Token (`airtable.personalAccessToken`)

- **Access Token** (`accessToken`): the personal access token. This value is secret.

The token needs access to the bases and tables that you use. The node does not set scopes.

The test of the credential calls `GET /v0/meta/whoami`.

Setup:

1. Open the Airtable Builder Hub at `https://airtable.com/create/tokens`.
2. Create a personal access token. Give it access to the bases that you use.
3. Copy the token.
4. In zerodot, create an **Airtable Personal Access Token** credential.
5. Paste the token into **Access Token**. Save and test the credential.

## License

AGPL-3.0-only
