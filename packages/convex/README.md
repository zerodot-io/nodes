# @zerodot/convex

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/convex/convex.svg" alt="Convex logo" width="48" height="48">

Run queries, mutations, and actions in Convex. The node calls a Convex deployment by function path. It can pass JSON arguments and return the value that the function returns.

## Install

In zerodot, go to **System > Nodes** and install **Convex**.

Manual: install `@zerodot/convex` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### Convex (`convex.api`)

- **Function**: run query, run mutation, run action

**Function Path.** The path of the function, in the form `module:function`, for example `messages:list`. The field is required.

**Arguments.** A JSON object with the arguments of the function. It can be an object or a JSON string. An empty value means no arguments. A value that is not a JSON object fails the run.

**Run Query.** Calls `POST {deployment URL}/api/query`.

**Run Mutation.** Calls `POST {deployment URL}/api/mutation`.

**Run Action.** Calls `POST {deployment URL}/api/action`.

Each call sends the path, the arguments, and `format: "json"` in the body.

**Output.** The output is the value that the function returns. The node does not return binary data.

## Behavior notes

- **Required fields.** Function Path is required. Bearer auth needs a token in the credential.
- **Errors.** When the function fails, the run fails. The error names the function, the HTTP status, and Convex's message. It adds a short hint for statuses 400, 401, 403, 404, 429, and 500. The error keeps the `errorData` of the function. The token never appears in an error.
- **Redirects.** The node does not follow redirects.
- **Retries.** The node does not retry.
- **Timeout.** Each run has a timeout of 30 seconds by default. The maximum is 300 seconds.
- **Binary data.** The node has no binary input or output.

## Credentials

### Convex connection (`convex.connection`)

- **Deployment URL** (`deploymentUrl`): The Convex deployment URL, such as `https://happy-animal-123.convex.cloud`. It must use `http` or `https`. A trailing slash, a trailing `/api`, a query, and a hash are removed. Any other path is kept, so a URL such as `https://convex.example.com/prefix` sends calls to `https://convex.example.com/prefix/api/...`. Not secret.
- **Auth Type** (`authType`): `None` (default) or `Bearer token`. Not secret.
- **Token** (`token`): A user token, sent as `Authorization: Bearer <token>`. Used only when Auth Type is `Bearer token`. Secret.

The credential has no scope setting. Use `None` for public functions. Use `Bearer token` for functions that need a user token.

The credential test calls a query named `__zerodot_connectivity_test__:ping`. The function does not exist. The test passes when the deployment answers with a function error, because that shows the deployment is reachable. Other errors fail the test.

Setup:

1. Copy the deployment URL of your Convex deployment.
2. If your functions need a user token, get a token for the user.
3. In zerodot, create a **Convex connection** credential.
4. Enter the deployment URL. Set Auth Type. For a bearer token, enter the token. Save the credential.

## License

AGPL-3.0-only
