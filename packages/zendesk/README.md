# @zerodot/zendesk

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/zendesk/zendesk.svg" alt="Zendesk logo" width="48" height="48">

Create, get, update, list, and search tickets, users, and organizations in Zendesk. Connect with your subdomain, the email of the user that owns the API token, and the token.

## Install

In zerodot, go to **System > Nodes** and install **Zendesk**.

Manual: install `@zerodot/zendesk` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### Zendesk (`zendesk.api`)

The node calls `https://{subdomain}.zendesk.com/api/v2`.

- **Ticket**: create, get, update, list, search
- **User**: create, get, update, list, search
- **Organization**: create, get, update, list, search

**Create a ticket.** Set **Subject** and **Comment Body**. The comment body is a public comment. These fields are optional:

- **Priority**: `low`, `normal`, `high`, or `urgent`
- **Type**: `problem`, `incident`, `question`, or `task`
- **Status**: `new`, `open`, `pending`, `hold`, `solved`, or `closed`
- **Requester ID** and **Assignee ID**
- **Tags**: a list of tags
- **Custom Fields**: a list of objects with an `id` and a `value`

**Create a user.** Set **Name**. These fields are optional: **Email**, **Role** (`end-user`, `agent`, or `admin`), **Verified**, **Organization ID**, and **Phone**.

**Create an organization.** Set **Name**. These fields are optional: **Domain Names** (a list), **Details**, and **Notes**.

**Get and update by ID.** **Get** and **Update** need **ID**, a positive whole number. Update sends only the fields you set. On a ticket, a **Comment Body** in an update adds a public comment, so leave **Comment Body** empty to update without a comment. **Subject**, **Comment Body**, and **Name** are optional for update. Create still needs them.

**Search.** Set **Query**.

- For tickets, the node adds `type:ticket` in front of the query when the query does not already contain it. For example, `status:open` is sent as `type:ticket status:open`.
- For users, the query is sent as is.
- For organizations, the query is sent as the organization `name`.

**List and search output.** List returns an object with the plural name of the record, for example `{ "tickets": [...] }`, `{ "users": [...] }`, or `{ "organizations": [...] }`. Search returns `{ "results": [...] }` for tickets, users, and organizations. The node reads the list from the answer by the name Zendesk uses for that endpoint: `results` for ticket search, `users` for user search, and `organizations` for organization search.

**Get, create, and update output.** The output is the record, for example the ticket object. If the answer has no record key, the output is the whole answer. If Zendesk sends no body, the output is `{ "success": true }`.

**Return All and Limit.** For list and search, **Limit** sets the number of records to return when **Return All** is off. The default is 100. The maximum is 1000. When **Return All** is on, list returns all records. Search stops at 1000 results.

**Pagination.** List uses cursor pagination with up to 100 records per request. When the cursor is not used, it follows the `links.next` or `next_page` link of the answer. Search follows `next_page` with up to 100 records per request.

**Binary data.** The node does not read or write binary data.

**Destructive operations.** None. The node has no delete operation.

**Limits.** Every request, including search and requests to a `next` link, is retried once after the wait when the answer is a rate limit (HTTP 429) with a `Retry-After` of 10 seconds or less. Other rate limit answers fail the run. A redirect makes the request fail. A `next_page` or `links.next` URL is followed only when it is `https` on your Zendesk subdomain. Any other URL fails the run, and the API token is not sent to it. The **Timeout** field sets the time limit for each request. It is 30 seconds by default and can be up to 300 seconds.

## Credentials

### Zendesk API token (`zendesk.apiToken`)

- **Subdomain** (`subdomain`): your Zendesk subdomain, for example `mycompany` for `mycompany.zendesk.com`. A full host or URL also works. The node keeps only the subdomain. This field is not secret.
- **Email** (`email`): the email address of the Zendesk user that owns the API token. This field is not secret.
- **API Token** (`apiToken`, secret): the API token from Zendesk Admin Center.

The node does not list token scopes. Requests use Basic auth with `email/token` and the API token.

Setup:

1. In Zendesk Admin Center, go to **Apps and integrations > APIs > Zendesk API**.
2. Create an API token, or copy an existing one.
3. In zerodot, create a **Zendesk API token** credential.
4. Enter your subdomain in **Subdomain**. Enter the email of the user that owns the token in **Email**.
5. Paste the token into **API Token**. Save the credential. The credential test calls `GET /api/v2/users/me.json`.

## License

AGPL-3.0-only
