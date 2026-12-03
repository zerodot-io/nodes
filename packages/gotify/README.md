# @zerodot/gotify

Gotify node package for zerodot.

## Credential

Create a **Gotify server** credential with your server URL and tokens from Gotify.

- **Server URL**: The base URL of your Gotify server, for example `https://gotify.example.com`.
- **App Token**: Required for creating messages.
- **Client Token**: Optional, but required for reading and deleting messages and listing applications.

## Operations

- **Message**: Create, Get All, Delete
- **Application**: Get All

## Notes

- Message creation uses the app token.
- Reading and deleting messages and listing applications use the client token.
