# @zerodot/graphql

GraphQL node package for zerodot.

## Credential

Create a **GraphQL Endpoint** credential with:

- **Endpoint URL**: the GraphQL HTTP endpoint URL.
- **Bearer Token** (optional): sent as an `Authorization: Bearer ...` header.
- **Headers** (optional): a JSON object with custom headers, for example `{"X-Api-Key":"..."}`.

## Operations

- **Execute**: Execute a GraphQL query or mutation.

## Notes

- Requests are sent as HTTP POST with a JSON body containing `query`, optional `variables`, and optional `operationName`.
- `Variables` must be a JSON object when provided.
- GraphQL responses with an `errors` array are treated as failures.
