# @zerodot/trello

Trello node package for zerodot.

## Credential

Create a **Trello API key and token** credential with your Trello API key and API token.

- Generate an API key and token from the [Trello Power-Up admin](https://trello.com/power-ups/admin).
- The token grants access to your Trello account; keep it secret.

## Operations

- **Card**: Create, Get, Update, Delete
- **List**: Get All (lists on a board)
- **Board**: Get All (boards for a member)

## Notes

- Trello API base URL: `https://api.trello.com/1`
- Card create requires a list ID.
- List Get All requires a board ID.
- Board Get All uses the member ID, defaulting to `me`.
