# @zerodot/technitium-dns

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/technitium-dns/technitium-dns.svg" alt="Technitium DNS logo" width="48" height="48">

Manage zones and DNS records in Technitium DNS Server. List, create, inspect, and delete zones. Add DNS records, and get the records of a domain or a zone. The node calls the HTTP API of your own Technitium DNS Server with an API token.

## Install

In zerodot, go to **System > Nodes** and install **Technitium DNS**.

Manual: install `@zerodot/technitium-dns` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### Technitium DNS (`technitium_dns.api`)

- **Zone**: Get All, Create, Get Options, Delete
- **Record**: Add, Get Many

**Zone.**

- **Get All** lists the zones of the server.
- **Create** makes a zone. **Zone** is required, for example `example.com`. **Zone Type** is `Primary` by default. The other types are Secondary, Stub, Forwarder, SecondaryForwarder, Catalog, and SecondaryCatalog. **Primary Name Server Addresses** takes comma-separated addresses or names. It is used for Secondary, Stub, SecondaryForwarder, and SecondaryCatalog zones.
- **Get Options** reads the options of a zone. The node also asks for the available TSIG key names and catalog zone names.
- **Delete** removes the zone that is named in **Zone**.

**Record.**

- **Add** adds a record. **Domain** is required. **Zone** is optional. When it is empty, Technitium DNS uses the closest authoritative zone. **Record Type** is `A` by default.
- The node checks these fields for each record type:
  - A and AAAA: **IP Address**
  - CNAME: **CNAME**
  - NS: **Name Server**
  - PTR: **PTR Name**
  - MX: **Exchange** and **Preference**
  - TXT: **Text**
  - SRV, DNAME, CAA, ANAME, FWD, and APP: the node has no field for their type-specific data.
- The common fields are **TTL** (in seconds; the server default is used when it is empty) and **Comments**.
- **Overwrite** is off by default. When it is on, the record set of the selected type is replaced.
- **Get Many** gets the records of **Domain**. **List Zone** is off by default. When it is on, the node gets all records of the zone, not only the records of the domain.

### Behavior notes

- **Zone names and domains.** The node removes spaces at the start and end of a name. It sends the name as you enter it.
- **Requests.** Every operation uses an HTTP GET request. This includes Create, Add, and Delete.
- **Output.** The node returns the JSON answer of Technitium DNS. For example, the answer has `status` and `response`. A JSON answer that is not an object is returned as `{ "value": ... }`. An empty answer is returned as `{ "success": true }`.
- **Errors.** The node fails when the HTTP status is an error. It also fails when the answer has `status` set to `error` or `invalid-token`, even with an HTTP 200. The message has the text from Technitium DNS and a hint. The API token is never in the message.
- **Destructive operations.** **Delete** removes a zone. **Add** with **Overwrite** on replaces the record set of that type.
- **Pagination.** None. Each run makes one call.
- **Binary data.** None.
- **Timeout.** The **Timeout** setting is in milliseconds. It is 30000 by default and up to 300000.
- **Retries.** None. A redirect makes the call fail.

## Credentials

### Technitium DNS API token (`technitium_dns.apiToken`)

- **Server URL** (`serverUrl`): the base URL of your server, for example `http://localhost:5380`. This value is not secret. Trailing slashes are removed.
- **API Token** (`apiToken`): the API token from Technitium DNS Server. This value is secret.

The token is sent as a Bearer token in the `Authorization` header of each request. The package does not set token scopes. A 403 error can mean that the token has no access to the zone or the action.

The credential is tested with `GET /api/user/session/get`.

Setup:

1. Open your Technitium DNS Server.
2. Create an API token in Technitium DNS Server.
3. In zerodot, create a **Technitium DNS API token** credential. Enter the server URL and the token.
4. Save the credential. zerodot runs the test.

## License

AGPL-3.0-only
