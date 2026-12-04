# @zerodot/graphql

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/graphql/graphql.svg" alt="GraphQL logo" width="48" height="48">

Execute GraphQL queries and mutations against any GraphQL HTTP endpoint. Send a query with optional variables and an operation name, and get the JSON response. Connect with an endpoint URL, and add a bearer token or custom headers if the endpoint needs them.

## Install

In zerodot, go to **System > Nodes** and install **GraphQL**.

Manual: install `@zerodot/graphql` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### GraphQL (`graphql.api`)

- **Execute**: run a GraphQL query or mutation

**Query.** Required. The text of the GraphQL document. The default is `query { __typename }`.

**Variables.** Optional. A JSON object, as text. An empty value sends no variables. Any other value that is not a JSON object stops the run before the request is sent.

**Operation Name.** Optional. Sent only when it is not empty. Use it when the document has more than one operation.

**Request.** The node sends an HTTP `POST` with a JSON body. The body has `query`, and `variables` and `operationName` when they are set. Mutations are sent in the same way as queries. The node does not check the operation type.

Example, with variables:

- Query: `query Viewer($id: ID!) { node(id: $id) { id } }`
- Variables: `{"id": "1"}`
- Operation Name: `Viewer`

**Output.** The node returns the JSON object that the endpoint sends, as it is. A GraphQL response usually has a `data` field.

**Errors.** The node fails when the response has a non-empty `errors` array, even if the HTTP status is 200. The error shows the message of the first error. A status code outside 200 to 299 stops the run and shows the status code and the message from the endpoint, when it has one. For 401, 403, 404, and 429, the error adds a hint. The bearer token and the header values are never in the error text. Redirects are errors. A response that is not a JSON object is an error.

**Pagination.** The node makes one request per run. It does not follow pages.

**Binary data.** Not used.

**Limits.** Each request waits up to `timeoutMs` (30000 milliseconds by default, up to 300000). The node does not retry a request.

## Credentials

- **GraphQL Endpoint** (`graphql.endpoint`): the endpoint URL and optional authentication.
  - **Endpoint URL** (`endpoint`): the GraphQL HTTP endpoint. It must be an `http` or `https` URL. This value is not secret.
  - **Bearer Token** (`bearerToken`): optional. It is sent as `authorization: Bearer <token>`. This value is secret.
  - **Headers** (`headers`): optional. A JSON object with string values, for example `{"X-Api-Key": "..."}`. The headers are sent with every request. Header names are not case-sensitive. A header with the same name as a default header (`accept`, `content-type`, or `user-agent`) replaces the default value. If two header names differ only in case, the later one is sent. This value is secret.

If **Bearer Token** is set, it replaces an `Authorization` header in **Headers**, in any case. Without a bearer token, the header in **Headers** is sent. Only one authorization value is sent.

The credential test sends the query `{ __typename }`, with a timeout of 10 seconds. The node does not set any scopes. The endpoint decides what a token may do.

1. Get the URL of the GraphQL HTTP endpoint.
2. If the endpoint uses a bearer token, create one in the service and copy it.
3. If the endpoint uses another header, such as an API key header, write it as a JSON object for **Headers**.
4. In zerodot, create a **GraphQL Endpoint** credential and enter the values.
5. Save the credential and run the test.

## License

AGPL-3.0-only
