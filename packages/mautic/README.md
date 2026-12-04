# @zerodot/mautic

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/mautic/mautic.svg" alt="Mautic logo" width="48" height="48">

Manage contacts, companies, campaigns, emails, and segments in a Mautic instance. Get, list, create, update, and delete records, add and remove contacts from companies, campaigns, and segments, and send emails. Connect with the base URL, a username, and a password.

## Install

In zerodot, go to **System > Nodes** and install **Mautic**.

Manual: install `@zerodot/mautic` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### Mautic (`mautic.api`)

- **Contact**: get, get many, create, update, delete
- **Company**: get, get many, create, update, delete, add contact, remove contact
- **Campaign**: get, get many, add contact, remove contact
- **Email**: get, get many, send to contact, send to segment
- **Segment**: get, get many, add contact, remove contact

**IDs.** Get, update, and delete use **ID**. Add and remove use the ID of the parent record and **Contact ID**. For example, a company uses **Company ID** and **Contact ID**. Send to contact uses **Email ID** and **Contact ID**. Send to segment uses **Email ID**. IDs go into the request path, and the node encodes them.

**Create and update.** Contacts and companies take **Fields**, a list of field aliases and values. The node sends the fields as the JSON body of the request. Creating a company needs `companyname` in **Fields**. Otherwise the node fails before it calls Mautic.

**Send to contact.** **Tokens** is an optional object of token replacements for the email. The node sends it as `tokens`.

**Send to segment.** **List IDs** is an optional list of segment IDs to send to. Leave it empty to send to the segments linked to the email. The node sends it as `listIds`.

**Get many.** The node lists the records of the resource. These fields apply:

- **Return All** (off by default) gets all records, page by page.
- **Limit** (30 by default, 1 to 200) sets the number of records when **Return All** is off.
- **Search** sends the `search` query parameter. The node does not check the syntax. For example, `ada` sends `search=ada`.
- **Order By** sends `orderBy`. **Order Direction** sends `orderByDir`, as `asc` or `desc`.

When **Return All** is off, the node makes one request. When it is on, the node asks for pages of 30 records. It stops when Mautic reports no more records, or when a page is empty. **Limit** does not apply then. If Mautic does not send a total, the node keeps asking for pages until a page is empty, or until a page is the same as the page before it.

**Output.** Get many returns one item for each record. Each record is a JSON object from Mautic. Segment lists are read from the `lists` key of the answer.

All other operations return the JSON answer of Mautic without change. An answer with no body returns `{ "success": true }`.

**Timeout.** `timeoutMs` sets the time limit of one call. The default is 30000. The allowed range is 1 to 300000.

**Binary data.** The node does not read or write binary data.

**Destructive operations.** Delete sends a delete request for one contact or company. The node does not ask for confirmation. Sending an email sends it to the contact or segment at once.

**Errors.** When Mautic returns an error status, the run fails. The message has the status and the error text from Mautic. For 400, 401, 403, 404, and 429 the message adds a hint. A redirect is an error. Credentials never appear in an error message.

**Limits.** The node makes no retries. It makes one request for each run, or one request for each page of a Return All run.

## Credentials

### Mautic basic auth (`mautic.basic`)

- **Base URL** (`baseUrl`): the URL of the Mautic instance, for example `https://mautic.example.com`. The node adds `/api` to it. It must use `http` or `https`. A trailing slash is removed. It is not secret.
- **Username** (`username`): the Mautic username. It is not secret.
- **Password** (`password`): the Mautic password. It is secret.

The node sends the username and password with HTTP Basic auth on each call. The node calls `/api/contacts` with a limit of 1 to test the credential, with a timeout of 10 seconds.

Setup:

1. In zerodot, create a **Mautic basic auth** credential.
2. Enter the base URL of your Mautic instance in **Base URL**.
3. Enter the Mautic username in **Username**.
4. Enter the Mautic password in **Password**.
5. Run the credential test.

## License

AGPL-3.0-only
