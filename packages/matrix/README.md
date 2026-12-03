# @zerodot/matrix

Matrix node package for zerodot.

## Credential

Create a **Matrix access token** credential with:

- **Homeserver URL**: the base URL of your Matrix homeserver, for example `https://matrix.org`
- **Access Token**: a Matrix access token for the account

## Operations

- **Message**: Send
- **Event**: Send
- **Room**: Get State, Join, Leave, List Joined

## Notes

- Uses the Matrix Client-Server API on the configured homeserver.
- Message send creates an `m.room.message` event with the configured message type (default `m.text`).
- Event send accepts event content as a JSON object.
- Room state can return all state events, or be filtered by event type and state key.
