# @zerodot/freshdesk

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/freshdesk/freshdesk.svg" alt="Freshdesk logo" width="48" height="48">

Create, get, list, and update tickets, contacts, and companies in Freshdesk. Connect with a Freshdesk domain and an API key.

## Install

In zerodot, go to **System > Nodes** and install **Freshdesk**.

Manual: install `@zerodot/freshdesk` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### Freshdesk (`freshdesk.api`)

- **Ticket**: create, get, list, update
- **Contact**: create, get, list, update
- **Company**: create, get, list, update

**Ticket create.** Set **Subject**. Set **Email** or **Requester ID**. One of the two is required. Other fields are optional:

- **Description**: HTML content of the ticket.
- **Status**: Open (2), Pending (3), Resolved (4), or Closed (5).
- **Priority**: Low (1), Medium (2), High (3), or Urgent (4).
- **Source**: Email (1), Portal (2), Phone (3), Chat (7), Feedback Widget (9), or Outbound Email (10).
- **Company ID**.
- **Ticket Custom Fields**: key and value pairs. They are sent as `custom_fields`. Empty fields are not sent.

**Ticket update.** Set **Ticket ID**. It is required. Set only the fields to change. These fields are sent when set: **Subject**, **Description**, **Email**, **Requester ID**, **Status**, **Priority**, **Source**, **Company ID**, and **Ticket Custom Fields**. **Subject** is optional on update. Freshdesk does not let you change the subject or description of an outbound email ticket.

**Ticket list.** Turn on **Include Description** to add the description to each ticket in a list. The list then sends `include=description` to Freshdesk.

**Contact create.** Set **Name**. It is required. Other fields are optional: **Email**, **Phone**, **Mobile**, **Job Title**, **Company ID** (the primary company), and **Contact Custom Fields**.

**Contact update.** Set **Contact ID**. It is required. Set only the fields to change. Each field that is set is sent.

**Company create.** Set **Name**. It is required. Other fields are optional: **Domains** (a list), **Description**, **Note**, and **Company Custom Fields**.

**Company update.** Set **Company ID**. It is required. **Domains** is sent only when the list has at least one domain. An empty list leaves the domains of the company unchanged, so update cannot remove all domains.

**Get.** Set the ID of the record. The output is the record as Freshdesk sends it.

**Lists.** **Page** starts at page 1. **Per Page** sets the number of records per request, from 1 to 100. The default is 30.

- **Return All** (off by default) reads all pages. It stops after 300 pages.
- When **Return All** is off, **Limit** sets the most records to return. It is from 1 to 30000, and the default is 100. The node reads more pages until it has that many records. It also stops after 300 pages. The node uses the same page size for every request. If **Limit** is not a multiple of **Per Page**, the last page returns more records than needed, and the node keeps only the first **Limit** records.

The node follows the `Link` header of Freshdesk to find the next page. It stops when there is no next page. The output is a list of records.

**Output.** Get, create, and update give the record as Freshdesk sends it. A call with an empty answer gives `{ "success": true }`. A list gives an array of records.

**Binary data.** The node does not read or write binary data.

**Destructive operations.** The node has no delete operation.

**Timeout and errors.** `timeoutMs` is the time for each request, in milliseconds. The default is 30000, and the range is 1 to 300000. Redirects are an error.

An error has the Freshdesk description, the field errors, and a short hint for the status code. The message does not include the API key. A 429 error also says how many seconds to wait, when Freshdesk sends `Retry-After`. The node does not retry a failed request.

**API limits.** A list sends one request for each page. The node does not wait between requests. A 429 error stops the call.

## Credentials

### Freshdesk API key (`freshdesk.apiKey`)

- **Domain** (required): your Freshdesk domain, for example `acme` or `acme.freshdesk.com`.
- **API Key** (secret, required): your Freshdesk API key.

Domain rules:

- A domain without a dot gets `.freshdesk.com`. `acme` becomes `acme.freshdesk.com`.
- A domain with a dot is used as it is.
- A full address is accepted. Only its host is used. A path is ignored.
- The node always uses `https`, also when the address starts with `http`.

The node sends the API key with HTTP Basic authentication. The key is the user name, and the password is `X`. The credential test calls `GET /agents/me`, with a timeout of 10 seconds.

Setup:

1. Sign in to Freshdesk.
2. Copy your Freshdesk API key.
3. In zerodot, create a **Freshdesk API key** credential.
4. Enter your **Domain**, for example `acme.freshdesk.com`.
5. Paste the key into **API Key**.
6. Run the credential test.

A 403 error means that the API key does not have access to the action.

## License

AGPL-3.0-only
