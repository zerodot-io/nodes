# @zerodot/brevo

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/brevo/brevo.svg" alt="Brevo logo" width="48" height="48">

Manage contacts and send transactional emails in Brevo. The node creates, gets, lists, updates, and deletes contacts. It also sends a transactional email with the Brevo API. Connect with a Brevo API key.

## Install

In zerodot, go to **System > Nodes** and install **Brevo**.

Manual: install `@zerodot/brevo` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### Brevo (`brevo.api`)

- **Contact**: create, get, get many, update, delete
- **Transactional Email**: send

The node has no trigger.

**Create a contact.** Set `email`. It is required. You can also set `attributes` (for example `FIRSTNAME`), `listIds`, `extId`, and `updateEnabled`. When `updateEnabled` is on, Brevo updates an existing contact.

**Get, update, and delete a contact.** Set `identifier`. It is required. Set **Identifier Type** (`identifierType`) to match it:

- **Email**: the identifier is an email address (default).
- **External ID**: the identifier is the external ID (`ext_id`).
- **Contact ID**: the identifier is the numeric contact ID.

The identifier is encoded in the URL path.

**Update.** Change `attributes`, `listIds` (add the contact to these lists), `unlinkListIds` (remove it from these lists), `emailBlacklisted`, and `smsBlacklisted`. Empty fields are not sent.

**Delete.** **Delete** removes the contact for good. The node does not ask for a confirmation.

**Get many contacts.** The node calls the contact list of Brevo. It returns an array of contacts. Each item is one contact object.

- `filters.sort`: `asc` (Oldest First) or `desc` (Newest First), by creation date.
- `filters.modifiedSince` and `filters.createdSince`: only contacts changed or created after this date. Use the format `YYYY-MM-DDTHH:mm:ss.SSSZ`.
- `filters.filter`: a Brevo filter expression, for example `equals(FIRSTNAME,"Ada")`.
- `returnAll`: off by default. When it is off, `limit` sets the number of contacts (1 to 5000, default 50). When it is on, the node gets all contacts that match, up to 5000.

**Pagination.** The node pages through the list with `limit` and `offset`, up to 100 contacts per request. It stops when it has the number of items it needs, or when Brevo has no more items. The output is never more than 5000 items.

**Send a transactional email.** Set:

- `sender.email`, required. `sender.name` is optional.
- `to`, required. One or more recipients. Each has an `email` and an optional `name`.
- Content, required. Set `templateId`, `htmlContent`, or `textContent`. The node checks that at least one is set. With a template, the template provides the content.
- `subject`, required when `templateId` is not set. The node checks that it is set in that case.

Other fields: `replyTo` (an email and an optional name), `params` (template or message parameters), and `tags`.

**Output.** A send returns the answer of Brevo, for example `{ "messageId": "..." }`. Get many returns an array. Other operations return the JSON answer of Brevo. Any operation returns `{ "success": true }` when Brevo answers with no body, for example on delete or update. The node does not use binary data.

**Destructive operations.** **Delete** removes a contact. It cannot be undone from zerodot.

**Requests and limits.** The node sends each request with the `api-key` header. A redirect is an error. **Timeout** (`timeoutMs`) is the limit for each request. The default is 30000 ms. The range is 1 to 300000 ms.

**Errors.** An error names the call and the HTTP status. It adds the message and the error code of Brevo, when Brevo sends them. The error never includes the API key. For status 429 the error says that Brevo limits the requests. It adds the number of seconds from the `Retry-After` header, when the header is set. The node does not retry.

## Credentials

### Brevo API key (`brevo.apiKey`)

- **API Key** (`apiKey`), required, secret. The Brevo API key.

Setup:

1. In Brevo, open **SMTP & API** settings and create an API key.
2. Copy the key.
3. In zerodot, create a **Brevo API key** credential. Paste the key into **API Key**.
4. Test the credential. The test calls the account endpoint of Brevo.

## License

AGPL-3.0-only
