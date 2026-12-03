# @zerodot/bitly

Bitly node package for zerodot.

## Credential

Create a **Bitly access token** credential with an access token from Bitly.

- Access tokens can be created in Bitly under **Settings > Developer settings > API**.

## Operations

- **Bitlink**: Create, Get, Update, Get Many (by group), Get Clicks Summary

## Notes

- Bitly API base URL: `https://api-ssl.bitly.com/v4`
- Bitlink IDs use the format `domain/hash`, for example `bit.ly/abc123`.
- List Bitlinks by Group requires a group GUID.
- Clicks Summary returns rolled-up click counts for a bitlink.
