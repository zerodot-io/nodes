# @zerodot/baserow

Baserow node package for zerodot.

## Credential

Create a **Baserow Database Token** credential with:

- **Base URL**: Your Baserow API URL, for example `https://api.baserow.io` (self-hosted URLs are supported)
- **Token**: Your Baserow database token

## Operations

- **Row**: List, Get, Create, Update, Delete
- **Table**: List
- **Field**: List

## Notes

- This node uses the Baserow database API with `Authorization: Token <token>`.
- Row List supports `page`/`size` pagination. Enable **Return All** to fetch every page until `next` is `null` or **Limit** is reached.
- Set **User Field Names** to send and receive human-readable field names instead of `field_<id>` keys.
- Delete returns `{ "success": true }` when Baserow responds with `204 No Content`.

