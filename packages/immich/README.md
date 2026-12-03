# @zerodot/immich

Immich node package for zerodot.

## Credential

Create an **Immich API key** credential with your Immich server URL and an API key from **Account Settings > API Keys**.

## Operations

- **Asset**: Get, Get All, Search
- **Album**: Get All, Get
- **User**: Get Current User

## Notes

- Immich REST API base path: `/api`
- Authentication uses the `x-api-key` header.
- Asset Get All uses `POST /api/search/metadata` with pagination.
- Asset Search uses `POST /api/search/smart` with a text query.
