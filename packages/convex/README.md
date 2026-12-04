# @zerodot/convex

Run queries, mutations, and actions in [Convex](https://www.convex.dev/).

## Credential

Create a **Convex connection** credential:

- **Deployment URL**: Your Convex deployment URL, such as `https://happy-animal-123.convex.cloud`.
- **Auth Type**: `None` for public functions, or `Bearer token` for functions that require a user token.
- **Token**: A user token when using bearer authentication.

## Node

### Convex

Run a Convex function by module path.

- **Run Query**: Calls `/api/query`.
- **Run Mutation**: Calls `/api/mutation`.
- **Run Action**: Calls `/api/action`.

Provide the function path as `module:function`, for example `messages:list`, and optional JSON args.
