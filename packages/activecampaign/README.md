# @zerodot/activecampaign

ActiveCampaign node package for zerodot.

## Credential

Create an **ActiveCampaign API** credential with:

- **API URL**: Your account API URL, for example `https://youraccount.api-us1.com`
- **API Key**: From ActiveCampaign **Settings > Developer**

## Operations

- **Contact**: Create, Sync/Upsert, Get, Get Many, Update, Delete
- **Deal**: Create, Get, Get Many, Update, Delete
- **Account**: Create, Get, Get Many, Update, Delete
- **Tag**: Create, Get Many, Add to Contact, Remove from Contact
- **List**: Get Many, Get, Add Contact, Update Contact Status

## Notes

- Uses ActiveCampaign v3 API under `/api/3`.
- Authentication uses the `Api-Token` header.
- List endpoints use `limit` and `offset` pagination and read `meta.total`.
