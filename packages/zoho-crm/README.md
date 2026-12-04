# @zerodot/zoho-crm

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/zoho-crm/zoho-crm.svg" alt="Zoho CRM logo" width="48" height="48">

Manage leads, contacts, accounts, and deals in Zoho CRM.

## Install

In zerodot, go to **System > Nodes** and install **Zoho CRM**.

Manual: install `@zerodot/zoho-crm` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Node

### Zoho CRM (`zoho-crm.api`)

- **Lead**: get, get many, create, update, delete, search
- **Contact**: get, get many, create, update, delete, search
- **Account**: get, get many, create, update, delete, search
- **Deal**: get, get many, create, update, delete, search

Uses the Zoho CRM v8 REST API. For **Get Many**, set **Fields** to the API field names you want (comma-separated). List requests use `page`/`per_page` pagination and follow `more_records` / `info.next_page_token` when available.

**Search** supports `criteria`, `email`, `phone`, or `word`. A search with no matches returns no items.

Create and update send records in the Zoho `{ data: [...] }` shape. The node reports per-record errors from Zoho multi-status responses.

## Credential

**Zoho CRM OAuth2** (`zoho-crm.oauth2`): connect a Zoho account with `clientId`, `clientSecret`, and the account region (`us`, `au`, `eu`, `in`, `cn`, `jp`, `sa`, `ca`). The region selects the Zoho accounts server for authorization and token exchange. The API domain comes from the token response (`api_domain`) when available.

Scopes:

- `ZohoCRM.modules.leads.ALL`
- `ZohoCRM.modules.contacts.ALL`
- `ZohoCRM.modules.accounts.ALL`
- `ZohoCRM.modules.deals.ALL`

The credential test calls `GET /crm/v8/users?type=CurrentUser`. Tokens are never logged or returned in error messages.

## License

AGPL-3.0-only
