# @zerodot/technitium-dns

Technitium DNS node package for zerodot.

## Credential

Create a **Technitium DNS API token** credential with:

- **Server URL**: Base URL of your Technitium DNS Server, for example `http://localhost:5380`
- **API Token**: API token created in Technitium DNS Server

## Operations

- **Zone**: Get All, Create, Get Options, Delete
- **Record**: Add, Get Many

## Notes

- Technitium DNS API base path: `/api/...` on your server URL
- The credential is tested with `GET /api/user/session/get`
- Zone operations use the zone domain name (for example `example.com`)
- Record operations take a domain and optional zone name; record add supports common record fields such as A/AAAA, CNAME, NS, PTR, MX, and TXT
