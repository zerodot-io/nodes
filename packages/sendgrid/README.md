# @zerodot/sendgrid

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/sendgrid/sendgrid.svg" alt="SendGrid logo" width="48" height="48">

Send emails and manage SendGrid marketing contacts, lists, templates, and global stats. Connect with a SendGrid API key. Use the EU base URL for EU regional subusers.

## Install

In zerodot, go to **System > Nodes** and install **SendGrid**.

Manual: install `@zerodot/sendgrid` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### SendGrid (`sendgrid.api`)

- **Mail**: send
- **Contact**: upsert, search, get by emails, delete
- **List**: get many, create, delete
- **Template**: get many, get, create
- **Stat**: get global

**Mail send.** Set **From Email** and **To**. **To** takes one or more addresses, separated by commas or new lines. The node sends one message with all of them in **To**, so the recipients can see each other. It calls `POST /v3/mail/send`. Set **Subject** unless a template provides it. Set at least one of **Text**, **HTML**, or **Template ID**. Other fields are optional: **From Name**, **Reply-To Email**, **Categories**, **Dynamic Template Data** (a JSON object), and **Sandbox Mode**. With Sandbox Mode on, SendGrid checks the request but does not send the email. Text and HTML are sent as content in that order.

**Contact upsert.** Set **Contacts**, a list of contact objects. Each contact should have at least an `email`. The fields are sent as you enter them. **List IDs** adds the contacts to marketing lists. SendGrid processes contacts in the background and returns a `job_id`.

**Contact search.** Set **Query** in SGQL, for example `email LIKE "%@example.com%"`. The node sends the query as it is. SendGrid returns the first 50 matching contacts.

**Contact get by emails.** Set **Emails**, separated by commas or new lines.

**Contact delete.** Set **Contact IDs**, separated by commas or new lines. Or turn on **Delete All Contacts**. When it is on, the node deletes all contacts and ignores the IDs. This cannot be undone by the node. SendGrid deletes contacts in the background and returns a `job_id`.

**List.** **Get Many** lists marketing lists. It takes **Page Size** (up to 200) and **Page Token**. **Create** needs **Name**. **Delete** needs **List ID**. With **Delete Contacts** on, SendGrid also deletes contacts that are on no other list.

**Template.** **Get Many** lists templates. It takes **Page Size** (50 by default, up to 200), **Page Token**, and **Generation** (`legacy` or `dynamic`). **Get** needs **Template ID**. **Create** needs **Name** and **Generation**.

**Global stats.** **Get Global** needs **Start Date** in `YYYY-MM-DD` format. **End Date** is optional, in the same format. **Aggregated By** is `day`, `week`, or `month`.

**Pagination.** Get Many for lists and templates returns one page. To read the next page, put the page token from the previous answer in **Page Token**. The node does not page for you.

**Output.** The node sends the JSON answer of SendGrid on the `out` port as `data`. A JSON array answer is wrapped as `{ "value": [...] }`. When SendGrid returns no body with status 202 or 204, the node returns `{ "success": true, "statusCode": <status> }`. For example, a mail send gives `{ "success": true, "statusCode": 202 }`. An empty answer with another status gives `{ "success": true }`. A body that is not JSON is treated as empty.

**Binary data.** The node does not read or write binary data.

**Retries and limits.** A request stops after the Timeout, 30 seconds by default and at most 300 seconds. When SendGrid answers HTTP 429, the node waits and tries again, up to three more times. It waits for the number of seconds in the `Retry-After` header, at most 10 seconds. When that header is missing or is not a number, it uses the `X-RateLimit-Reset` header if that is set. If neither header gives a wait, it waits 500 ms, then 1 s, then 2 s. After the last try, the node fails with the rate limit message.

**Errors.** A failed call gives the SendGrid error messages, with the field name when SendGrid gives one. Status 401 says SendGrid did not accept the API key. Status 403 says the key may lack the permission. Status 404 says to check the IDs. Status 400 says to check the fields.

## Credentials

- **SendGrid API Key** (`sendgrid.apiKey`):
  - **API Key** (`apiKey`): a SendGrid API key with the permissions the operations need. Secret.
  - **Base URL** (`baseUrl`): `https://api.sendgrid.com` (Global, the default) or `https://api.eu.sendgrid.com` (EU). Use EU for EU regional subusers. Not secret.

The node sends the API key as `Authorization: Bearer <key>`. The credential test calls `GET /v3/scopes`.

Setup steps:

1. In SendGrid, open **Settings > API Keys** and create an API key. Give it the permissions the operations you need use.
2. Copy the key. SendGrid shows it when you create it.
3. In zerodot, create a **SendGrid API Key** credential. Enter the API key.
4. Choose the **Base URL**. Use the EU URL for EU regional subusers.
5. Test the credential.

## License

AGPL-3.0-only
