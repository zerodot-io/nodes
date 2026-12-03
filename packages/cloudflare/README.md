# @zerodot/cloudflare

Cloudflare node package for zerodot.

## Credential

Create a **Cloudflare API token** credential with an API token from the Cloudflare dashboard. Give the token the permissions needed for the resources you use (for example, Zone:Read and DNS:Edit).

## Operations

- **Zone**: List, Get
- **DNS Record**: List, Create, Update, Delete

## Notes

- Uses the Cloudflare API v4 at `https://api.cloudflare.com/client/v4`.
- DNS record updates use `PUT` and send the fields you provide.
