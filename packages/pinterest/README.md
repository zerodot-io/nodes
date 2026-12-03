# @zerodot/pinterest

Pinterest node package for zerodot.

## Credential

Create a **Pinterest access token** credential with a Pinterest API v5 OAuth 2.0 access token from the [Pinterest Developer Portal](https://developers.pinterest.com/).

## Operations

- **Pin**: Create, Get, Delete
- **Board**: List, Get
- **User**: Get Current User

## Notes

- Pinterest API v5 base URL: `https://api.pinterest.com/v5`
- Pin creation uses an image URL media source (`source_type: image_url`).
- Board listing supports `pageSize` and `bookmark` for pagination.
